/**
 * Fast, zero-Python local hybrid code search over the SQLite deep map:
 *  - Semantic search via Int8 Model2Vec vectors stored in `code_chunks`
 *  - Full-text lexical search via SQLite FTS5 (`code_chunks_fts`) with CJK bigrams
 *  - Related-code lookup via direct vector cosine similarity
 */
import { existsSync, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { loadStaticModel, isStaticModelDir, dotInt8 } from './local-embed.js'

const MAX_CHUNK_LINES = 50
const CHUNK_STRIDE = 40
const MAX_CHUNK_CHARS = 3200
const matrixCache = new Map()

/** Split camelCase/snake_case + emit CJK bigrams so SQLite FTS5 unicode61 indexes both Chinese & English cleanly. */
export function buildFtsText(text, fileId = '', symbolName = '') {
  const base = `${fileId} ${symbolName} ${String(text || '').slice(0, MAX_CHUNK_CHARS)}`
  const splitCamel = base.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_./\\-]+/g, ' ')
  const bigrams = []
  for (const match of base.matchAll(/[\u3400-\u9fff]{2,}/g)) {
    const run = match[0]
    for (let i = 0; i < run.length - 1; i += 1) bigrams.push(run.slice(i, i + 2))
  }
  return bigrams.length ? `${splitCamel} ${bigrams.join(' ')}` : splitCamel
}

/**
 * Partition one source file into semantically coherent chunks anchored to AST/QML nodes
 * when available, plus sliding windows for uncovered top-level lines.
 */
export function chunkFileForIndex(fileId, source, nodes = []) {
  const lines = String(source || '').split('\n')
  if (!lines.length || (lines.length === 1 && !lines[0].trim())) return []
  const chunks = []
  const covered = new Uint8Array(lines.length + 1)
  const sorted = [...(nodes || [])]
    .filter((n) => ['function', 'method', 'class', 'handler', 'signal', 'interface', 'type'].includes(n.kind) && n.startLine >= 1)
    .sort((a, b) => a.startLine - b.startLine || (b.endLine - b.startLine) - (a.endLine - a.startLine))

  const pushSlice = (start, end, nodeId = '', symbolName = '') => {
    const s = Math.max(1, Math.min(lines.length, start))
    const e = Math.max(s, Math.min(lines.length, end))
    const text = lines.slice(s - 1, e).join('\n').slice(0, MAX_CHUNK_CHARS)
    if (!text.trim()) return
    chunks.push({ fileId, nodeId, symbolName, startLine: s, endLine: e, text })
    for (let i = s; i <= e; i += 1) covered[i] = 1
  }

  for (const node of sorted) {
    const start = Math.max(1, Number(node.startLine) || 1)
    const end = Math.max(start, Math.min(lines.length, Number(node.endLine) || start))
    if (end - start + 1 <= MAX_CHUNK_LINES) {
      pushSlice(start, end, node.id || '', node.name || '')
    } else {
      for (let cursor = start; cursor <= end; cursor += CHUNK_STRIDE) {
        const sliceEnd = Math.min(end, cursor + MAX_CHUNK_LINES - 1)
        pushSlice(cursor, sliceEnd, node.id || '', node.name || '')
        if (sliceEnd >= end) break
      }
    }
  }

  // Cover any remaining non-empty lines outside declarations (imports, routes, top-level code).
  let runStart = -1
  for (let i = 1; i <= lines.length; i += 1) {
    if (!covered[i] && lines[i - 1].trim()) {
      if (runStart < 0) runStart = i
    } else if (runStart > 0) {
      for (let cursor = runStart; cursor < i; cursor += CHUNK_STRIDE) {
        const sliceEnd = Math.min(i - 1, cursor + MAX_CHUNK_LINES - 1)
        pushSlice(cursor, sliceEnd, '', '')
        if (sliceEnd >= i - 1) break
      }
      runStart = -1
    }
  }
  if (runStart > 0) {
    for (let cursor = runStart; cursor <= lines.length; cursor += CHUNK_STRIDE) {
      const sliceEnd = Math.min(lines.length, cursor + MAX_CHUNK_LINES - 1)
      pushSlice(cursor, sliceEnd, '', '')
      if (sliceEnd >= lines.length) break
    }
  }
  return chunks
}

/** Delete and re-index all chunks (+ FTS5 + Int8 vectors) for one file inside an active map DB. */
export function replaceFileChunks(db, { fileId, source, nodes = [], modelDir = '' }) {
  const oldRows = db.prepare('SELECT id, fts_text, file_id, symbol_name FROM code_chunks WHERE file_id=?').all(fileId)
  if (oldRows.length) {
    const delFts = db.prepare("INSERT INTO code_chunks_fts(code_chunks_fts, rowid, fts_text, file_id, symbol_name) VALUES('delete', ?, ?, ?, ?)")
    for (const row of oldRows) {
      try { delFts.run(row.id, row.fts_text, row.file_id, row.symbol_name) } catch {}
    }
    db.prepare('DELETE FROM code_chunks WHERE file_id=?').run(fileId)
  }
  const chunks = chunkFileForIndex(fileId, source, nodes)
  if (!chunks.length) return 0
  const model = modelDir && isStaticModelDir(modelDir) ? loadStaticModel(modelDir) : null
  const insChunk = db.prepare('INSERT INTO code_chunks(file_id, node_id, symbol_name, start_line, end_line, text, fts_text, vec_i8) VALUES(?,?,?,?,?,?,?,?)')
  const insFts = db.prepare('INSERT INTO code_chunks_fts(rowid, fts_text, file_id, symbol_name) VALUES(?,?,?,?)')
  for (const chunk of chunks) {
    const ftsText = buildFtsText(chunk.text, chunk.fileId, chunk.symbolName)
    let vecBuf = null
    if (model) {
      const embedInput = `${chunk.fileId} ${chunk.symbolName}\n${chunk.text}`
      const v = model.embedInt8(embedInput)
      vecBuf = Buffer.from(v.buffer, v.byteOffset, v.byteLength)
    }
    const info = insChunk.run(chunk.fileId, chunk.nodeId, chunk.symbolName, chunk.startLine, chunk.endLine, chunk.text, ftsText, vecBuf)
    insFts.run(Number(info.lastInsertRowid), ftsText, chunk.fileId, chunk.symbolName)
  }
  return chunks.length
}

/** True when `dbPath` has indexed code chunks (optionally requiring vectors). */
export function hasLocalChunks(dbPath, { requireVectors = false } = {}) {
  if (!dbPath || !existsSync(dbPath)) return false
  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const sql = requireVectors ? 'SELECT count(*) AS c FROM code_chunks WHERE vec_i8 IS NOT NULL' : 'SELECT count(*) AS c FROM code_chunks'
    return (db.prepare(sql).get()?.c || 0) > 0
  } catch { return false }
  finally { try { db?.close() } catch {} }
}

/** Load and cache all Int8 chunk vectors for a DB in one contiguous typed array for <5ms scans. */
function loadChunkMatrix(dbPath) {
  if (!dbPath || !existsSync(dbPath)) return null
  let mtimeMs = 0
  try { mtimeMs = statSync(dbPath).mtimeMs } catch { return null }
  const cached = matrixCache.get(dbPath)
  if (cached && cached.mtimeMs === mtimeMs) return cached
  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const rows = db.prepare('SELECT id, file_id, node_id, symbol_name, start_line, end_line, text, vec_i8 FROM code_chunks WHERE vec_i8 IS NOT NULL').all()
    if (!rows.length) return null
    const dim = rows[0].vec_i8.byteLength
    const flat = new Int8Array(rows.length * dim)
    const meta = new Array(rows.length)
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i]
      if (r.vec_i8.byteLength === dim) flat.set(new Int8Array(r.vec_i8.buffer, r.vec_i8.byteOffset, dim), i * dim)
      meta[i] = { id: r.id, file: r.file_id, nodeId: r.node_id || '', symbolName: r.symbol_name || '', startLine: r.start_line, endLine: r.end_line, snippet: r.text }
    }
    const entry = { mtimeMs, dim, flat, meta }
    matrixCache.set(dbPath, entry)
    if (matrixCache.size > 4) matrixCache.delete(matrixCache.keys().next().value)
    return entry
  } catch { return null }
  finally { try { db?.close() } catch {} }
}

/** Millisecond semantic search directly over SQLite Int8 vectors using pure-Node Model2Vec. */
export function searchLocalVectors(dbPath, query, { modelDir, topK = 12, snippetLines = 12 } = {}) {
  const q = String(query || '').trim()
  if (!q || !modelDir || !isStaticModelDir(modelDir)) return []
  const matrix = loadChunkMatrix(dbPath)
  if (!matrix) return []
  const model = loadStaticModel(modelDir)
  if (model.dim !== matrix.dim) return []
  const qVec = model.embedInt8(q)
  const { flat, dim, meta } = matrix
  const count = meta.length
  const scored = new Array(count)
  for (let i = 0; i < count; i += 1) {
    scored[i] = { index: i, score: dotInt8(qVec, flat, i * dim) }
  }
  scored.sort((a, b) => b.score - a.score)
  const limit = Math.max(1, Math.min(30, Number(topK) || 12))
  return scored.slice(0, limit).filter((x) => x.score > 0).map(({ index, score }) => {
    const m = meta[index]
    const snippet = snippetLines > 0 ? m.snippet.split('\n').slice(0, snippetLines).join('\n') : m.snippet
    return { file: m.file, startLine: m.startLine, endLine: m.endLine, score: Number(score.toFixed(5)), snippet, nodeId: m.nodeId, symbolName: m.symbolName }
  })
}

/** Millisecond related-code lookup via direct cosine similarity against the target chunk vector. */
export function findLocalRelated(dbPath, file, line, { topK = 6, snippetLines = 8 } = {}) {
  const matrix = loadChunkMatrix(dbPath)
  if (!matrix) return []
  const { flat, dim, meta } = matrix
  const normFile = String(file || '').replace(/\\/g, '/')
  const targetLine = Math.max(1, Number(line) || 1)
  let targetIdx = -1
  let bestSpan = Infinity
  for (let i = 0; i < meta.length; i += 1) {
    const m = meta[i]
    if (m.file !== normFile) continue
    if (m.startLine <= targetLine && m.endLine >= targetLine) {
      const span = m.endLine - m.startLine
      if (span < bestSpan) { bestSpan = span; targetIdx = i }
    }
  }
  if (targetIdx < 0) targetIdx = meta.findIndex((m) => m.file === normFile)
  if (targetIdx < 0) return []
  const targetVec = flat.subarray(targetIdx * dim, (targetIdx + 1) * dim)
  const scored = []
  for (let i = 0; i < meta.length; i += 1) {
    if (i === targetIdx) continue
    const score = dotInt8(targetVec, flat, i * dim)
    if (score > 0.15) scored.push({ index: i, score, sameFile: meta[i].file === normFile ? 1 : 0 })
  }
  scored.sort((a, b) => a.sameFile - b.sameFile || b.score - a.score)
  const limit = Math.max(1, Math.min(12, Number(topK) || 6))
  return scored.slice(0, limit).map(({ index, score }) => {
    const m = meta[index]
    const snippet = snippetLines > 0 ? m.snippet.split('\n').slice(0, snippetLines).join('\n') : m.snippet
    return { file: m.file, startLine: m.startLine, endLine: m.endLine, score: Number(score.toFixed(5)), snippet, nodeId: m.nodeId, symbolName: m.symbolName }
  })
}

/** Extract safe FTS5 OR terms from natural language / identifiers (with CJK bigrams). */
function ftsTerms(query) {
  const raw = String(query || '')
  const out = new Set()
  for (const m of raw.matchAll(/[A-Za-z_][A-Za-z0-9_]{1,}/g)) {
    const word = m[0].toLowerCase()
    if (!['the', 'and', 'for', 'with', 'this', 'that', 'from', 'where', 'what', 'how', 'when'].includes(word)) out.add(word)
    for (const part of m[0].replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/)) {
      if (part.length >= 2) out.add(part)
    }
  }
  for (const m of raw.matchAll(/[\u3400-\u9fff]{2,}/g)) {
    const run = m[0]
    for (let i = 0; i < run.length - 1; i += 1) out.add(run.slice(i, i + 2))
  }
  return [...out].slice(0, 18)
}

/** Millisecond lexical search using SQLite FTS5 BM25 ranking over indexed code chunks. */
export function searchLocalFts(dbPath, query, { topK = 16 } = {}) {
  if (!dbPath || !existsSync(dbPath)) return []
  const terms = ftsTerms(query)
  if (!terms.length) return []
  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const matchExpr = terms.map((t) => `"${t.replace(/"/g, '')}"`).join(' OR ')
    const rows = db.prepare(`
      SELECT c.file_id, c.node_id, c.symbol_name, c.start_line, c.end_line, c.text, -bm25(code_chunks_fts) AS rank
      FROM code_chunks_fts
      JOIN code_chunks c ON c.id = code_chunks_fts.rowid
      WHERE code_chunks_fts MATCH ?
      ORDER BY bm25(code_chunks_fts)
      LIMIT ?
    `).all(matchExpr, Math.max(1, Math.min(40, Number(topK) || 16)))
    return rows.map((r) => ({
      file: r.file_id,
      nodeId: r.node_id || '',
      symbolName: r.symbol_name || '',
      startLine: r.start_line,
      endLine: r.end_line,
      score: Number(r.rank) || 0,
      snippet: String(r.text || '').slice(0, 600),
    }))
  } catch { return [] }
  finally { try { db?.close() } catch {} }
}

export function clearLocalSearchCache(dbPath) {
  if (dbPath) matrixCache.delete(dbPath)
  else matrixCache.clear()
}
