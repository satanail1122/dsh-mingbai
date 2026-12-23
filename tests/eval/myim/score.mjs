#!/usr/bin/env node
/**
 * 示例项目 金标离线评分器。只读 SQLite 地图，不调用模型。
 *
 * 用法：node tests/eval/myim/score.mjs [map.sqlite]
 * 默认读取 ~/.dsh/workspace-wiki-data/maps/mine-6ece7a31af.sqlite
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const DEFAULT_DB = path.join(os.homedir(), '.dsh', 'workspace-wiki-data', 'maps', 'mine-6ece7a31af.sqlite')
const RESOLVED_CONFIDENCE = ['resolved', 'resolved_by_adapter']

export function loadGolden(file = path.join(HERE, 'golden.json')) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function shortestPath(db, fromIds, toIds, maxDepth, anyConfidence = false) {
  const targets = new Set(toIds)
  const seen = new Set(fromIds)
  const queue = fromIds.map((id) => [id])
  while (queue.length) {
    const pathIds = queue.shift()
    const last = pathIds.at(-1)
    if (targets.has(last) && pathIds.length > 1) return pathIds
    if (pathIds.length - 1 >= maxDepth) continue
    const rows = anyConfidence
      ? db.prepare('SELECT to_id FROM edges WHERE from_id=? AND to_id IS NOT NULL').all(last)
      : db.prepare(`SELECT to_id FROM edges WHERE from_id=? AND to_id IS NOT NULL AND confidence IN (${RESOLVED_CONFIDENCE.map(() => '?').join(',')})`).all(last, ...RESOLVED_CONFIDENCE)
    for (const row of rows) {
      if (!row.to_id || seen.has(row.to_id)) continue
      seen.add(row.to_id)
      queue.push([...pathIds, row.to_id])
    }
  }
  return null
}

export function scoreGolden(dbPath, goldenOrFile) {
  const golden = typeof goldenOrFile === 'string' ? loadGolden(goldenOrFile) : goldenOrFile
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const questions = golden.questions.map((question) => {
      const resolved = question.expectedNodes.map((expected) => {
        const rows = db.prepare('SELECT id,name,kind,file_id,start_line,end_line FROM nodes WHERE file_id=? AND name=?').all(expected.file, expected.symbol)
        return { ...expected, found: rows.length > 0, ids: rows.map((row) => row.id), kinds: rows.map((row) => row.kind) }
      })
      const hits = resolved.filter((item) => item.found).length
      const paths = (question.expectedPaths || []).map((expectedPath) => {
        const fromIds = resolved.filter((item) => item.symbol === expectedPath.from).flatMap((item) => item.ids)
        const toIds = resolved.filter((item) => item.symbol === expectedPath.to).flatMap((item) => item.ids)
        const pathIds = fromIds.length && toIds.length ? shortestPath(db, fromIds, toIds, expectedPath.maxDepth, Boolean(expectedPath.anyConfidence)) : null
        let path = null
        if (pathIds) {
          path = pathIds.map((id) => {
            const row = db.prepare('SELECT name,file_id,kind FROM nodes WHERE id=?').get(id)
            return row ? `${row.name} (${row.file_id || row.kind})` : id
          })
        }
        return { from: expectedPath.from, to: expectedPath.to, found: Boolean(pathIds), path }
      })
      const pathNames = paths.flatMap((item) => item.path || []).join(' | ')
      const noiseViolations = (question.noise || []).filter((name) => pathNames.includes(name))
      return {
        id: question.id,
        prompt: question.prompt,
        nodes: resolved.map((item) => ({ file: item.file, symbol: item.symbol, found: item.found, kinds: item.kinds })),
        nodeRecall: resolved.length ? hits / resolved.length : 1,
        paths,
        pathFound: paths.length ? paths.every((item) => item.found) : true,
        noiseViolations,
      }
    })
    const nodeTotal = questions.reduce((sum, item) => sum + item.nodes.length, 0)
    const nodeHits = questions.reduce((sum, item) => sum + item.nodes.filter((node) => node.found).length, 0)
    return {
      projectId: golden.projectId,
      questions,
      summary: {
        questions: questions.length,
        nodeRecall: nodeTotal ? nodeHits / nodeTotal : 1,
        pathsFound: questions.filter((item) => item.pathFound).length,
        pathsTotal: questions.length,
        noiseViolations: questions.reduce((sum, item) => sum + item.noiseViolations.length, 0),
      },
    }
  } finally { db.close() }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dbPath = process.argv[2] || DEFAULT_DB
  if (!fs.existsSync(dbPath)) { console.error(`找不到地图数据库：${dbPath}`); process.exit(2) }
  const result = scoreGolden(dbPath, loadGolden())
  console.log(JSON.stringify(result, null, 2))
  console.log(`\n金标得分: nodeRecall=${(result.summary.nodeRecall * 100).toFixed(1)}% pathFound=${result.summary.pathsFound}/${result.summary.pathsTotal} noise=${result.summary.noiseViolations}`)
  if (result.summary.nodeRecall < 1 || result.summary.pathsFound < result.summary.pathsTotal || result.summary.noiseViolations > 0) process.exitCode = 1
}
