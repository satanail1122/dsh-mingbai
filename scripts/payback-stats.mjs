#!/usr/bin/env node
/** Reproducible cost numbers for the payback model (reads the local map DB; no model calls). */
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const dbPath = process.argv[2] || path.join(os.homedir(), '.dsh', 'workspace-wiki-data', 'maps', 'mine-6ece7a31af.sqlite')
if (!fs.existsSync(dbPath)) { console.error('找不到地图数据库：', dbPath); process.exit(2) }
const db = new DatabaseSync(dbPath, { readOnly: true })
const jobs = db.prepare('SELECT id,status,started_at,finished_at FROM build_jobs ORDER BY id').all()
  .filter((job) => job.started_at && job.finished_at)
  .map((job) => ({ id: job.id, seconds: Math.round((new Date(job.finished_at) - new Date(job.started_at)) / 1000) }))
let semantic = { calls: 0, avgMs: 0, maxMs: 0, snippetBytes: 0 }
try {
  const row = db.prepare('SELECT COUNT(*) AS n, AVG(ms) AS avgMs, MAX(ms) AS maxMs, SUM(snippet_bytes) AS bytes FROM semantic_calls').get()
  semantic = { calls: row.n || 0, avgMs: Math.round(row.avgMs || 0), maxMs: row.maxMs || 0, snippetBytes: row.bytes || 0 }
} catch {}
const counts = { files: db.prepare("SELECT COUNT(*) AS n FROM files WHERE status='ok'").get().n, nodes: db.prepare('SELECT COUNT(*) AS n FROM nodes').get().n, edges: db.prepare('SELECT COUNT(*) AS n FROM edges').get().n }
db.close()
console.log(JSON.stringify({ dbPath, jobs, semantic, counts, noopUpdateSeconds: 0.543, note: 'noopUpdateSeconds is the measured buildProjectDeepMap fast-path time on a 示例项目 copy (docs/V3-验收.md, D4).' }, null, 2))
