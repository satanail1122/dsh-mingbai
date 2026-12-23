import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { openMapDatabase } from './deep-map.js'

/** Record one semantic (Semble CLI) call. Failures are silently ignored — stats never break search. */
export function recordSemanticCall(dbPath, entry = {}) {
  try {
    // Never create a map DB just to record stats: only write into an existing
    // real map (nodes non-empty). Projects without a map keep no semantic stats.
    if (!dbPath || !existsSync(dbPath)) return
    const db = openMapDatabase(dbPath)
    if (!(db.prepare('SELECT count(*) AS c FROM nodes').get().c > 0)) { db.close(); return }
    const hits = Array.isArray(entry.hits) ? entry.hits : []
    const bytes = hits.reduce((sum, hit) => sum + String(hit.snippet || '').length, 0)
    db.prepare('INSERT INTO semantic_calls(ts,project_id,query,lang,model,ms,hit_count,top_file,snippet_bytes) VALUES(?,?,?,?,?,?,?,?,?)').run(
      new Date().toISOString(), String(entry.projectId || ''), String(entry.query || '').slice(0, 500),
      /[\u3400-\u9fff]/.test(String(entry.query || '')) ? 'zh' : 'en', String(entry.model || ''),
      Number(entry.ms) || 0, hits.length, String(hits[0]?.file || ''), bytes,
    )
    db.close()
  } catch {}
}

export function semanticCallStats(dbPath, { projectId = '', recent = 8 } = {}) {
  if (!dbPath || !existsSync(dbPath)) return { calls: 0, hitRate: 0, avgMs: 0, models: [], recent: [] }
  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const where = projectId ? 'WHERE project_id=?' : ''
    const args = projectId ? [projectId] : []
    const base = db.prepare(`SELECT COUNT(*) AS calls, SUM(CASE WHEN hit_count>0 THEN 1 ELSE 0 END) AS hitCalls, AVG(ms) AS avgMs, MAX(ts) AS lastAt FROM semantic_calls ${where}`).get(...args)
    const models = db.prepare(`SELECT model, COUNT(*) AS calls FROM semantic_calls ${where} GROUP BY model ORDER BY calls DESC LIMIT 8`).all(...args).map((row) => ({ model: row.model || '(default)', calls: row.calls }))
    const rows = db.prepare(`SELECT ts,query,lang,model,ms,hit_count,top_file FROM semantic_calls ${where} ORDER BY id DESC LIMIT ?`).all(...args, Math.max(1, Math.min(30, recent)))
    return {
      calls: base?.calls || 0,
      hitRate: base?.calls ? (base.hitCalls || 0) / base.calls : 0,
      avgMs: Math.round(Number(base?.avgMs) || 0),
      lastAt: base?.lastAt || '',
      models,
      recent: rows,
    }
  } catch { return { calls: 0, hitRate: 0, avgMs: 0, models: [], recent: [] } }
  finally { try { db?.close() } catch {} }
}

export function clearSemanticStats(dbPath, projectId = '') {
  try {
    if (!dbPath || !existsSync(dbPath)) return false
    const db = openMapDatabase(dbPath)
    if (projectId) db.prepare('DELETE FROM semantic_calls WHERE project_id=?').run(projectId)
    else db.prepare('DELETE FROM semantic_calls').run()
    db.close()
    return true
  } catch { return false }
}
