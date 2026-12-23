#!/usr/bin/env node
/**
 * 真实使用导向的语义模型对比：
 *   - 三个模型：dsh-semble 默认 blink-code、soupe1hn2、soupe1hn2judge
 *   - dataset-b 110 题（zh/en）回归：raw vs map-aware（仅 zh）
 *   - 示例项目 金标 10 题（真实仓库 + 真实问法）：raw vs map-aware，文件命中 + 符号节点命中
 *   - 记录时延/首次索引耗时，输出 JSON 供盲评与报告使用
 *
 * 用法：node scripts/semantic-ab.mjs [--out results-real.json] [--workers 3]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createSemble } from '../lib/semble.js'
import { rankSemanticHits } from '../lib/semantic-rank.js'
import { metricsForQuery, aggregate, DATASET } from '../tests/eval/semantic/score.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const MODEL_ROOT = '<models>/distill/models'
export const MODELS = {
  'blink-code': 'minishlab/blink-code-16M-int8',
  soupe1hn2: path.join(MODEL_ROOT, 'semble-zh-qwen3-soupe1hn2-512d-int8'),
  soupe1hn2judge: path.join(MODEL_ROOT, 'semble-zh-qwen3-soupe1hn2judge-512d-int8'),
}
const CACHE_ROOT = path.join(os.homedir(), '.dsh', 'workspace-wiki-data', 'ab-semble-cache')
const EVAL_MAPS = '/tmp/mingbai-semantic-maps'
const MYIM_ROOT = '<project>'
const MYIM_DB = path.join(os.homedir(), '.dsh', 'workspace-wiki-data', 'maps', 'mine-6ece7a31af.sqlite')
const GOLDEN = path.join(ROOT, 'tests', 'eval', 'myim', 'golden.json')

const args = process.argv.slice(2)
const argvValue = (flag, fallback) => { const i = args.indexOf(flag); return i >= 0 && args[i + 1] ? args[i + 1] : fallback }
const WORKERS = Math.max(1, Math.min(6, Number(argvValue('--workers', '3')) || 3))
const OUT = path.resolve(argvValue('--out', path.join(ROOT, 'tests', 'eval', 'semantic', 'results-real.json')))

const modelsToRun = (argvValue('--models', '') || Object.keys(MODELS).join(','))
  .split(',').map((s) => s.trim()).filter(Boolean)
  .filter((name) => MODELS[name])

function semanticFor(modelName) {
  return { enabled: true, modelName, sparseModelName: '', cacheLocation: CACHE_ROOT, hfEndpoint: process.env.HF_ENDPOINT || '', timeoutMs: 600000, content: ['code'], modelByLanguage: {} }
}

const median = (arr) => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y); const m = Math.floor(a.length / 2); return Math.round(a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) }
const pct = (arr, p) => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y); return Math.round(a[Math.min(a.length - 1, Math.floor(a.length * p))]) }

function mapDbForRepo(repo) { return path.join(EVAL_MAPS, `${path.basename(repo)}.sqlite`) }

function rerankHits(dbPath, query, hits) {
  if (!dbPath || !fs.existsSync(dbPath)) return hits
  return rankSemanticHits(dbPath, hits.map((hit, index) => ({ ...hit, rankScore: 1 / (30 + index + 1) })), { query, limit: Math.max(10, hits.length) })
    .map((hit) => ({ file: hit.file, startLine: hit.startLine, endLine: hit.endLine, rankScore: hit.rankScore }))
}

function loadMyimExpected(db) {
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'))
  return golden.questions.map((q) => {
    const nodes = []
    for (const expected of q.expectedNodes || []) {
      const rows = db.prepare('SELECT file_id, name, start_line, end_line FROM nodes WHERE file_id=? AND name=?').all(expected.file, expected.symbol)
      for (const row of rows) nodes.push({ file: row.file_id, symbol: row.name, startLine: row.start_line, endLine: row.end_line })
    }
    return { id: q.id, query: q.prompt, expectedFiles: [...new Set((q.expectedNodes || []).map((n) => n.file))], nodes }
  })
}

function hitMatchesNode(hit, node) {
  if (hit.file !== node.file) return false
  return Number(hit.startLine) <= Number(node.endLine) && Number(hit.endLine) >= Number(node.startLine)
}

function myimMetrics(hits, expected, k = 10) {
  const top = hits.slice(0, k)
  const files = new Set(expected.expectedFiles)
  const fileAt = (n) => top.slice(0, n).find((hit) => files.has(hit.file)) || null
  const nodeAt = (n) => top.slice(0, n).map((hit, index) => ({ hit, index })).find(({ hit }) => expected.nodes.some((node) => hitMatchesNode(hit, node))) || null
  const firstNode = nodeAt(k)
  const foundNodes = expected.nodes.filter((node) => top.some((hit) => hitMatchesNode(hit, node)))
  return {
    k,
    fileHit1: fileAt(1) ? 1 : 0,
    fileHit3: fileAt(3) ? 1 : 0,
    fileHit5: fileAt(5) ? 1 : 0,
    fileHit10: fileAt(10) ? 1 : 0,
    nodeHit1: nodeAt(1) ? 1 : 0,
    nodeHit3: nodeAt(3) ? 1 : 0,
    nodeHit5: nodeAt(5) ? 1 : 0,
    nodeHit10: nodeAt(10) ? 1 : 0,
    nodeMRR: firstNode ? 1 / (firstNode.index + 1) : 0,
    nodeRecall10: expected.nodes.length ? foundNodes.length / expected.nodes.length : 0,
  }
}

const avg = (rows, key) => rows.length ? Number((rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(4)) : 0

async function main() {
  fs.mkdirSync(CACHE_ROOT, { recursive: true })
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  console.log(`models: ${modelsToRun.join(', ')} · workers=${WORKERS} · cache=${CACHE_ROOT}`)
  if (!fs.existsSync(path.join(EVAL_MAPS, 'workplace.sqlite'))) {
    console.log('building eval maps for dataset-b ...')
    execFileSync(process.execPath, [path.join(ROOT, 'tests', 'eval', 'semantic', 'build-eval-maps.mjs'), EVAL_MAPS], { stdio: 'inherit' })
  }
  const annotations = JSON.parse(fs.readFileSync(DATASET, 'utf8'))
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'))
  const result = {
    generatedAt: new Date().toISOString(),
    note: '模型为本地/远程 Semble 嵌入模型；dataset-b 指标为 chunk 级 graded nDCG@10；示例项目 指标为 file/symbol 命中。raw=仅 Semble 排序，map=叠加明白 rankSemanticHits（中文）。',
    workers: WORKERS,
    configs: {},
  }
  for (const name of modelsToRun) {
    const modelName = MODELS[name]
    const semantic = semanticFor(modelName)
    console.log(`\n=== ${name} ===`)
    const entry = { modelName, cacheDir: '', datasetB: {}, myim: {}, coldStart: {}, latency: {} }
    // We need per-model cache dir to report size; semanticEnv computes it. Derive by import lazily.
    const { semanticCacheFor } = await import('../lib/semantic-config.js')
    entry.cacheDir = semanticCacheFor(semantic, modelName)

    // --- dataset-b ---
    const instances = Array.from({ length: WORKERS }, () => createSemble({ semantic }))
    for (const lang of ['zh', 'en']) {
      const rows = []; const errors = []; const latencies = []; let coldMs = null; let next = 0
      const t0 = Date.now()
      async function work(slot) {
        const semble = instances[slot]
        for (;;) {
          const index = next++; if (index >= annotations.length) return
          const item = annotations[index]
          const query = lang === 'zh' ? item.query_zh : item.query_en
          const t = Date.now()
          try {
            const hits = await semble.search(item.repo, query, { topK: 20, snippetLines: 0 })
            const ms = Date.now() - t
            latencies.push(ms)
            if (coldMs === null) coldMs = ms
            const raw = hits.map((hit) => ({ file: String(hit.file).replace(/\\/g, '/'), startLine: hit.startLine, endLine: hit.endLine }))
            const rawRow = { id: item.id, ...metricsForQuery(raw, item.positives) }
            let mapRow = null
            if (lang === 'zh') {
              const reranked = rerankHits(mapDbForRepo(item.repo), query, raw)
              mapRow = { id: item.id, ...metricsForQuery(reranked, item.positives) }
            }
            rows.push({ id: item.id, raw: rawRow, map: mapRow })
          } catch (error) { errors.push({ id: item.id, error: String(error?.message || error).slice(0, 300) }) }
        }
      }
      await Promise.all(instances.map((_, slot) => work(slot)))
      const rawMetrics = aggregate(rows.map((r) => r.raw))
      const out = { n: rows.length, errors: errors.length, sec: Math.round((Date.now() - t0) / 100) / 10, raw: { metrics: rawMetrics, latencyMs: { median: median(latencies), p90: pct(latencies, 0.9), cold: coldMs } } }
      if (lang === 'zh') out.map = { metrics: aggregate(rows.map((r) => r.map).filter(Boolean)) }
      entry.datasetB[lang] = out
      entry.coldStart[`dataset-b:${lang}`] = coldMs
      entry.latency[`dataset-b:${lang}`] = { median: median(latencies), p90: pct(latencies, 0.9) }
      console.log(`dataset-b ${lang}: raw=${JSON.stringify(rawMetrics)} errors=${errors.length} sec=${out.sec}` + (out.map ? ` map=${JSON.stringify(out.map.metrics)}` : ''))
    }

    // --- 示例项目 golden (zh) ---
    {
      const { DatabaseSync } = await import('node:sqlite')
      const db = new DatabaseSync(MYIM_DB, { readOnly: true })
      let expected
      try { expected = loadMyimExpected(db) } finally { db.close() }
      const rows = []; const errors = []; const latencies = []; const hitsForJudge = {}; let coldMs = null; let next = 0
      const t0 = Date.now()
      function workMyim(slot) {
        const semble = instances[slot]
        return (async () => {
          for (;;) {
            const index = next++; if (index >= golden.questions.length) return
            const q = expected[index]
            const t = Date.now()
            try {
              const hits = await semble.search(MYIM_ROOT, q.query, { topK: 10, snippetLines: 0 })
              const ms = Date.now() - t
              latencies.push(ms); if (coldMs === null) coldMs = ms
              const raw = hits.map((hit) => ({ file: String(hit.file).replace(/\\/g, '/'), startLine: hit.startLine, endLine: hit.endLine, snippet: String(hit.snippet || '').slice(0, 600) }))
              const rawMetrics = myimMetrics(raw, q)
              const reranked = rerankHits(MYIM_DB, q.query, raw)
              const mapMetrics = myimMetrics(reranked, q)
              rows.push({ id: q.id, raw: rawMetrics, map: mapMetrics })
              hitsForJudge[q.id] = { query: q.query, raw: raw.slice(0, 5), map: reranked.slice(0, 5) }
            } catch (error) { errors.push({ id: q.id, error: String(error?.message || error).slice(0, 300) }) }
          }
        })()
      }
      await Promise.all(instances.map((_, slot) => workMyim(slot)))
      const keys = ['fileHit1', 'fileHit3', 'fileHit5', 'fileHit10', 'nodeHit1', 'nodeHit3', 'nodeHit5', 'nodeHit10', 'nodeMRR', 'nodeRecall10']
      const agg = (field) => Object.fromEntries(keys.map((k) => [k, avg(rows.map((r) => r[field]), k)]))
      entry.myim = {
        n: rows.length, errors: errors.length, sec: Math.round((Date.now() - t0) / 100) / 10,
        raw: { metrics: agg('raw'), latencyMs: { median: median(latencies), p90: pct(latencies, 0.9), cold: coldMs } },
        map: { metrics: agg('map') },
        perQuestion: rows,
        hitsForJudge,
      }
      entry.coldStart['myim'] = coldMs
      entry.latency.myim = { median: median(latencies), p90: pct(latencies, 0.9) }
      console.log(`myim raw=${JSON.stringify(entry.myim.raw.metrics)}`)
      console.log(`myim map=${JSON.stringify(entry.myim.map.metrics)} errors=${errors.length} cold=${coldMs}ms`)
      try {
        let size = 0
        const walk = (dir) => { for (const ent of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, ent.name); if (ent.isDirectory()) walk(p); else size += fs.statSync(p).size } }
        walk(entry.cacheDir)
        entry.cacheBytes = size
        console.log(`cache size ${(size / 1024 / 1024).toFixed(1)} MB at ${entry.cacheDir}`)
      } catch {}
    }
    result.configs[name] = entry
    // Persist progressively so partial results survive an interruption.
    fs.writeFileSync(OUT, JSON.stringify(result, null, 2))
  }
  result.finishedAt = new Date().toISOString()
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2))
  console.log('\nwrote', OUT)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
