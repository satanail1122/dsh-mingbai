import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

/**
 * Map-aware re-ranking for semantic candidate hits.
 *
 * Semble returns ranked chunks (file + line range). 「明白」 has the persisted
 * deep map, so each chunk can be anchored to the node(s) it covers. We use
 * that anchor to reward real definitions / event handlers / identifier matches
 * and to reward files that contribute several semantic hits. The score stays
 * a candidate ordering — never a claim of a call edge.
 */

function nameWords(name) {
  return String(name || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9_]+/).filter((word) => word.length >= 2)
}

/** Map-aware re-ranking helped Chinese natural-language queries but hurt English ones in dataset-b (see docs/semantic-eval.md). */
export function isChineseQuery(query) { return /[\u3400-\u9fff]/.test(String(query || '')) }

export function queryTokens(query) {
  const text = String(query || '').toLowerCase()
  const out = new Set((text.match(/[a-z_][a-z0-9_]{2,}/g) || []).filter((token) => !['the', 'and', 'for', 'with', 'this', 'that', 'from', 'when', 'what', 'how'].includes(token)))
  try {
    if (typeof Intl?.Segmenter === 'function') for (const part of new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)) {
      if (part.isWordLike && /^[\u3400-\u9fff]{2,}$/u.test(part.segment)) out.add(part.segment)
    }
  } catch {}
  return [...out]
}

function anchorFor(db, hit) {
  try {
    return db.prepare(`SELECT id,kind,name,file_id,start_line,end_line FROM nodes
      WHERE file_id=? AND start_line<=? AND end_line>=?
      ORDER BY (end_line-start_line) ASC, start_line ASC LIMIT 1`).get(hit.file, hit.endLine, hit.startLine) || null
  } catch { return null }
}

function outDegree(db, nodeId) {
  try { return db.prepare("SELECT COUNT(*) AS n FROM edges WHERE from_id=? AND kind NOT IN ('reads_field','writes_field') AND kind <> 'contains'").get(nodeId)?.n || 0 } catch { return 0 }
}

/**
 * Re-rank semantic hits using the SQLite deep map. Safe to call when no map
 * database exists (returns the input sorted by rankScore only).
 * @param {string|null} dbPath
 * @param {Array<object>} hits  — objects with file/startLine/endLine/rankScore
 * @param {{query?:string, limit?:number}} options
 */
export function rankSemanticHits(dbPath, hits, { query = '', limit = 14 } = {}) {
  if (!Array.isArray(hits) || !hits.length) return []
  let db = null
  try { if (dbPath && existsSync(dbPath)) db = new DatabaseSync(dbPath, { readOnly: true }) } catch {}
  try {
    const tokens = queryTokens(query)
    const lowered = String(query || '').toLowerCase()
    const fileCounts = new Map()
    for (const hit of hits) fileCounts.set(hit.file, (fileCounts.get(hit.file) || 0) + 1)
    const scored = hits.map((hit) => {
      const base = Number(hit.rankScore) || 0
      let bonus = 0
      const reasons = []
      let anchor = null
      if (db) {
        const row = anchorFor(db, hit)
        if (row) {
          anchor = { id: row.id, kind: row.kind, name: row.name, startLine: row.start_line, endLine: row.end_line }
          const kindBonus = ['function', 'method', 'handler', 'signal', 'class'].includes(row.kind) ? 0.12 : 0
          bonus += kindBonus
          if (kindBonus) reasons.push(`命中${row.kind} ${row.name}`)
          if (['handler', 'signal'].includes(row.kind) || /^on[A-Z:]/.test(row.name || '')) { bonus += 0.15; reasons.push('命中事件入口') }
          const words = nameWords(row.name)
          const wordHit = words.some((word) => word.length >= 3 && (tokens.includes(word) || lowered.includes(word)))
          if (wordHit) { bonus += 0.3; reasons.push('问题词与符号名匹配') }
          if (row.name && lowered.includes(String(row.name).toLowerCase()) && String(row.name).length >= 4) { bonus += 0.2; reasons.push('用户提到了这个符号') }
          if (outDegree(db, row.id) > 0) { bonus += 0.05 }
        }
      }
      if (/(^|\/)(tests?|__tests__)\//i.test(hit.file || '') || /\.(test|spec)\./i.test(hit.file || '')) bonus -= 0.15
      if ((fileCounts.get(hit.file) || 0) > 1) { bonus += 0.08; reasons.push(`同文件另有 ${fileCounts.get(hit.file) - 1} 个语义命中`) }
      return { ...hit, mapAnchor: anchor, rrfScore: base, rankScore: base * (1 + bonus), mapReasons: reasons }
    })
    scored.sort((a, b) => Number(b.rankScore || 0) - Number(a.rankScore || 0) || String(a.file).localeCompare(String(b.file)) || (a.startLine || 0) - (b.startLine || 0))
    return scored.slice(0, Math.max(1, Math.min(50, limit)))
  } finally { try { db?.close() } catch {} }
}
