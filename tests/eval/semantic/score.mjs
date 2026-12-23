#!/usr/bin/env node
/**
 * dataset-b 中文语义检索基准（110 题 × 3 仓库，chunk 级 relevance）。
 *
 * 用法（在插件根目录）：
 *   node tests/eval/semantic/score.mjs --lang zh --label blink-code \
 *     --model-name minishlab/blink-code-16M-int8 \
 *     --cache "/.../semble-zh-distill-2026-12/data/semble-index-blink-code"
 *
 * --lang zh|en|both  --limit N  --workers 3  --out <path>
 * 不传 --model-name 用 Semble 默认模型。--cache 指向已有索引可免重建。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSemble } from '../../../lib/semble.js'
import { rankSemanticHits } from '../../../lib/semantic-rank.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const DATASET = path.join(HERE, 'dataset-b.json')

export function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return Number(aStart) <= Number(bEnd) && Number(bStart) <= Number(aEnd)
}

/** Graded relevance of one semantic hit: highest relevance among annotated chunks it overlaps. */
export function gradedRelevance(result, positives) {
  let rel = 0
  for (const positive of positives) {
    if (result.file === positive.file && rangesOverlap(result.startLine, result.endLine, positive.start_line, positive.end_line)) {
      rel = Math.max(rel, Number(positive.relevance ?? 1))
    }
  }
  return rel
}

export function dcg(graded, k = 10) {
  let total = 0
  for (let i = 0; i < Math.min(k, graded.length); i++) total += (Number(graded[i]) || 0) / Math.log2(i + 2)
  return total
}

export function ndcgAtK(graded, ideal, k = 10) {
  const idcg = dcg([...ideal].sort((a, b) => b - a), k)
  return idcg > 0 ? dcg(graded, k) / idcg : 0
}

export function mrr(graded, k = 10) {
  for (let i = 0; i < Math.min(k, graded.length); i++) if ((Number(graded[i]) || 0) > 0) return 1 / (i + 1)
  return 0
}

/** Metrics for one query: results are Mingbai semantic hits {file,startLine,endLine}. */
export function metricsForQuery(results, positives, k = 10) {
  const graded = results.map((result) => gradedRelevance(result, positives))
  const binary = graded.map((value) => (value > 0 ? 1 : 0))
  const ideal = positives.map((positive) => Number(positive.relevance ?? 1)).sort((a, b) => b - a)
  const total = ideal.reduce((sum, value) => sum + value, 0)
  const seen = new Set(); const fileGraded = []
  for (const result of results) {
    if (seen.has(result.file)) continue
    seen.add(result.file)
    fileGraded.push(Math.max(0, ...positives.filter((positive) => positive.file === result.file).map((positive) => Number(positive.relevance ?? 1))))
  }
  return {
    ndcg10_graded: ndcgAtK(graded, ideal, k),
    ndcg10_binary: ndcgAtK(binary, ideal, k),
    mrr_graded: mrr(graded, k),
    recall10_graded: total > 0 ? Math.min(1, graded.slice(0, k).reduce((sum, value) => sum + value, 0) / total) : 0,
    file_mrr: mrr(fileGraded, k),
    file_hit5: fileGraded.slice(0, 5).some((value) => value > 0) ? 1 : 0,
  }
}

export function aggregate(rows) {
  const keys = ['ndcg10_graded', 'ndcg10_binary', 'mrr_graded', 'recall10_graded', 'file_mrr', 'file_hit5']
  const out = {}
  for (const key of keys) out[key] = rows.length ? Number((rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(4)) : 0
  return out
}

export async function runBenchmark({ annotations, lang = 'zh', limit = 0, workers = 3, semantic, rerank = null, onProgress } = {}) {
  const items = annotations.slice(0, limit || annotations.length)
  const instances = Array.from({ length: Math.max(1, Math.min(6, workers)) }, () => createSemble({ semantic }))
  const rows = []; const errors = []; let next = 0; let done = 0
  async function work(slot) {
    for (;;) {
      const index = next++; if (index >= items.length) return
      const item = items[index]; const query = lang === 'zh' ? item.query_zh : item.query_en
      try {
        const results = await instances[slot].search(item.repo, query, { topK: 20, snippetLines: 0 })
        let mapped = results.map((hit) => ({ file: String(hit.file).replace(/\\/g, '/'), startLine: hit.startLine, endLine: hit.endLine }))
        if (rerank) mapped = rerank(item.repo, query, mapped)
        rows.push({ id: item.id, ...metricsForQuery(mapped, item.positives) })
      } catch (error) { errors.push({ id: item.id, error: String(error?.message || error).slice(0, 300) }) }
      done += 1
      onProgress?.(done, items.length)
    }
  }
  await Promise.all(instances.map((_, slot) => work(slot)))
  return { lang, n: rows.length, errors, metrics: aggregate(rows), rows }
}

function parseArgs(argv) {
  const out = { lang: 'zh', limit: 0, workers: 3, label: 'default', modelName: '', cache: '', out: '', maps: '' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--lang') out.lang = argv[++i]
    else if (a === '--limit') out.limit = Number(argv[++i]) || 0
    else if (a === '--workers') out.workers = Number(argv[++i]) || 3
    else if (a === '--label') out.label = argv[++i]
    else if (a === '--model-name') out.modelName = argv[++i]
    else if (a === '--cache') out.cache = argv[++i]
    else if (a === '--out') out.out = argv[++i]
    else if (a === '--maps') out.maps = argv[++i]
  }
  return out
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2))
  const annotations = JSON.parse(fs.readFileSync(DATASET, 'utf8'))
  const semantic = { enabled: true, modelName: args.modelName, sparseModelName: '', cacheLocation: args.cache, hfEndpoint: process.env.HF_ENDPOINT || '', timeoutMs: 300000, content: ['code'], modelByLanguage: {} }
  const languages = args.lang === 'both' ? ['zh', 'en'] : [args.lang]
  const result = { dataset: 'dataset-b', label: args.label, modelName: args.modelName || '(default)', cache: args.cache, maps: args.maps || null, languages: {}, startedAt: new Date().toISOString() }
  const rerank = args.maps ? (repo, query, hits) => {
    const db = path.join(args.maps, `${path.basename(repo)}.sqlite`)
    if (!fs.existsSync(db)) return hits
    return rankSemanticHits(db, hits.map((hit, index) => ({ ...hit, rankScore: 1 / (30 + index + 1) })), { query, limit: 20 })
  } : null
  for (const lang of languages) {
    const started = Date.now()
    const run = await runBenchmark({ annotations, lang, limit: args.limit, workers: args.workers, semantic, rerank, onProgress: (done, total) => { if (done % 20 === 0 || done === total) process.stderr.write(`[${args.label} ${lang}] ${done}/${total}\n`) } })
    result.languages[lang] = { n: run.n, errors: run.errors.length, metrics: run.metrics, sec: Math.round((Date.now() - started) / 100) / 10 }
    process.stdout.write(`${args.label} ${lang}: ${JSON.stringify(run.metrics)} errors=${run.errors.length} sec=${result.languages[lang].sec}\n`)
  }
  result.finishedAt = new Date().toISOString()
  const outPath = args.out || path.join(HERE, `results-${args.label}-${args.lang.replace('both', 'zh-en')}.json`)
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2))
  console.log('wrote', outPath)
}
