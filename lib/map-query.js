import { existsSync, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

function open(dbPath) { return new DatabaseSync(dbPath, { readOnly: true }) }

/**
 * True only when a real map exists (file present AND nodes table non-empty).
 * Semantic stats can leave empty shell DBs behind; mere file existence must not
 * be treated as "has map", or queries hit an empty DB instead of falling back.
 */
export function hasMapNodes(dbPath) {
  if (!dbPath || !existsSync(dbPath)) return false
  let db
  try {
    db = open(dbPath)
    return db.prepare('SELECT count(*) AS c FROM nodes').get().c > 0
  } catch { return false }
  finally { try { db?.close() } catch {} }
}

const summaryCache = new Map()
/** Lightweight live counts for the always-on prompt reminder; cached by file mtime. */
export function deepMapSummary(dbPath) {
  if (!dbPath || !existsSync(dbPath)) return null
  let mtimeMs = 0
  try { mtimeMs = statSync(dbPath).mtimeMs } catch { return null }
  const cached = summaryCache.get(dbPath)
  if (cached && cached.mtimeMs === mtimeMs) return cached.summary
  let db
  try {
    db = open(dbPath)
    const count = (table) => { try { return db.prepare(`SELECT count(*) AS c FROM ${table}`).get().c } catch { return 0 } }
    const nodes = count('nodes')
    const summary = nodes > 0 ? { nodes, edges: count('edges'), regions: count('regions'), routes: count('routes') } : null
    summaryCache.set(dbPath, { mtimeMs, summary })
    return summary
  } catch { return null }
  finally { try { db?.close() } catch {} }
}
function out(row) {
  if (!row) return null
  return { id: row.id || row.nodeId, kind: row.kind, name: row.name, fileId: row.file_id ?? row.fileId ?? '', startLine: row.start_line ?? row.startLine ?? 1, endLine: row.end_line ?? row.endLine ?? row.start_line ?? row.startLine ?? 1, labels: [] }
}

/** Query definitions, handlers, signals and routes from the persisted SQLite map. */
export function searchDeepNodes(dbPath, query, { limit = 20, kind = null, fileId = null } = {}) {
  const db = open(dbPath)
  try {
    const terms = String(query || '').toLowerCase().split(/[\s,，。;；/]+/).filter((w) => w.length >= 2).slice(0, 12)
    if (!terms.length) return []
    const where = terms.map(() => '(lower(name) LIKE ? OR lower(id) LIKE ? OR lower(file_id) LIKE ?)').join(' AND ')
    const args = []; for (const term of terms) { const like = `%${term}%`; args.push(like, like, like) }
    let sql = `SELECT * FROM nodes WHERE ${where}`; const extra = []
    if (kind) { sql += ' AND kind=?'; extra.push(kind) }
    if (fileId) { sql += ' AND file_id=?'; extra.push(fileId) }
    sql += ' LIMIT ?'; args.push(...extra, Math.max(1, Math.min(50, limit)))
    return db.prepare(sql).all(...args).map(out)
  } finally { db.close() }
}

function nodeById(db, id) { return db.prepare('SELECT * FROM nodes WHERE id=?').get(id) }
function resolveDeepNode(db, { file, line, symbol, nodeId }) {
  if (nodeId) return nodeById(db, nodeId)
  if (!file) return null
  if (symbol) return db.prepare('SELECT * FROM nodes WHERE file_id=? AND name=? ORDER BY start_line LIMIT 1').get(file, symbol)
  if (line != null) return db.prepare('SELECT * FROM nodes WHERE file_id=? AND start_line<=? AND end_line>=? ORDER BY (end_line-start_line) ASC LIMIT 1').get(file, Number(line), Number(line))
  return null
}

/** Persisted-map equivalent of translator.neighbors; only resolved/candidate edges with a target are returned. */
export function deepNeighbors(dbPath, { file, line, symbol, nodeId, direction = 'both', limit = 24 } = {}) {
  const db = open(dbPath)
  try {
    let node = resolveDeepNode(db, { file, line, symbol, nodeId })
    let children = []
    if (!node && file) {
      children = db.prepare('SELECT * FROM nodes WHERE file_id=? LIMIT 80').all(file)
      if (!children.length) throw new Error(`项目地图里没有这个文件：${file}`)
      // Whole-file query: aggregate edges of declarations in that file.
      node = { id: `file:${file}`, kind: 'file', name: file.split('/').pop(), file_id: file, start_line: 1, end_line: 1 }
    }
    if (!node) throw new Error('项目地图里没有找到对应代码节点')
    const seedIds = children.length ? children.map((c) => c.id) : [node.id]
    const result = []; const seen = new Set()
    const push = (row, dir) => {
      if (!row || seen.has(`${dir}:${row.edge_kind}:${row.node_id}`)) return
      seen.add(`${dir}:${row.edge_kind}:${row.node_id}`)
      result.push({ direction: dir === 'in' ? 'upstream' : 'downstream', edgeKind: row.edge_kind, confidence: row.confidence, reason: row.evidence || '', file: row.file_id || '', line: row.start_line || 1, endLine: row.end_line || row.start_line || 1, nodeId: row.node_id, kind: row.kind, name: row.name, snippet: '' })
    }
    for (const seed of seedIds) {
      if (direction !== 'downstream') for (const row of db.prepare(`SELECT e.kind AS edge_kind,e.confidence,e.evidence,n.id AS node_id,n.kind,n.name,n.file_id,n.start_line,n.end_line FROM edges e JOIN nodes n ON n.id=e.from_id WHERE e.to_id=? AND e.from_id<>? AND e.kind NOT IN ('reads_field','writes_field') ORDER BY n.file_id,n.start_line LIMIT ?`).all(seed, seed, limit)) push(row, 'in')
      if (direction !== 'upstream') for (const row of db.prepare(`SELECT e.kind AS edge_kind,e.confidence,e.evidence,n.id AS node_id,n.kind,n.name,n.file_id,n.start_line,n.end_line FROM edges e JOIN nodes n ON n.id=e.to_id WHERE e.from_id=? AND e.to_id<>? AND e.kind NOT IN ('reads_field','writes_field') ORDER BY n.file_id,n.start_line LIMIT ?`).all(seed, seed, limit)) push(row, 'out')
      if (result.length >= limit) break
    }
    return { projectId: '', node: out(node), neighbors: result.slice(0, Math.max(1, Math.min(60, limit))), source: 'deep-map-sqlite' }
  } finally { db.close() }
}

/** Reverse/forward closure over resolved and candidate edges; results never claim runtime certainty. */
export function deepImpact(dbPath, { files = [], limit = 36 } = {}) {
  const wanted = new Set(files); if (!wanted.size) throw new Error('请提供至少一个文件路径')
  const db = open(dbPath)
  try {
    const all = db.prepare('SELECT * FROM nodes WHERE file_id IS NOT NULL AND file_id<>?').all('')
    const seeds = all.filter((n) => wanted.has(n.file_id)); if (!seeds.length) throw new Error('项目地图里没有这些文件的节点')
    const byId = new Map(all.map((n) => [n.id, n])); const result = new Map()
    const walk = (seed, dir, depth) => {
      if (depth > 2) return
      const rows = dir === 'in'
        ? db.prepare("SELECT e.kind AS edge_kind,e.confidence,e.evidence,n.id AS node_id FROM edges e JOIN nodes n ON n.id=e.from_id WHERE e.to_id=? AND e.from_id<>? AND e.kind NOT IN ('reads_field','writes_field')").all(seed.id, seed.id)
        : db.prepare("SELECT e.kind AS edge_kind,e.confidence,e.evidence,n.id AS node_id FROM edges e JOIN nodes n ON n.id=e.to_id WHERE e.from_id=? AND e.to_id<>? AND e.kind NOT IN ('reads_field','writes_field')").all(seed.id, seed.id)
      for (const row of rows) {
        const n = byId.get(row.node_id); if (!n || wanted.has(n.file_id)) continue
        const key = `${dir}:${n.id}`; const isTest = /(^|\/)(tests?|__tests__)\//i.test(n.file_id || '') || /\.(test|spec)\./i.test(n.file_id || '')
        if (!result.has(key)) result.set(key, { direction: dir === 'in' ? 'upstream' : 'downstream', depth, isTest, edgeKind: row.edge_kind, confidence: row.confidence, reason: row.evidence || '', nodeId: n.id, kind: n.kind, name: n.name, file: n.file_id || '', line: n.start_line || 1, endLine: n.end_line || n.start_line || 1, snippet: '' })
        walk(n, dir, depth + 1)
      }
    }
    for (const seed of seeds) { walk(seed, 'in', 1); walk(seed, 'out', 1) }
    const nodes = [...result.values()].sort((a, b) => Number(b.isTest) - Number(a.isTest) || a.depth - b.depth || a.file.localeCompare(b.file)).slice(0, Math.max(1, Math.min(80, limit)))
    let resources = []
    try {
      const placeholders = files.map(() => '?').join(',')
      resources = db.prepare(`SELECT n.name AS name, COUNT(DISTINCT e.from_id) AS users, COUNT(DISTINCT f.file_id) AS files, SUM(CASE WHEN e.kind='writes_field' THEN 1 ELSE 0 END) AS writes, SUM(CASE WHEN e.kind='reads_field' THEN 1 ELSE 0 END) AS reads FROM edges e JOIN nodes n ON n.id=e.to_id JOIN nodes f ON f.id=e.from_id WHERE e.kind IN ('reads_field','writes_field') AND f.file_id IN (${placeholders}) GROUP BY n.id HAVING users>=2 ORDER BY files DESC, users DESC LIMIT 12`).all(...files)
    } catch {}
    return { projectId: '', seedCount: seeds.length, seeds: seeds.slice(0, 8).map((n) => ({ name: n.name, kind: n.kind, line: n.start_line || 1 })), upstream: nodes.filter((n) => n.direction === 'upstream'), downstream: nodes.filter((n) => n.direction === 'downstream'), tests: nodes.filter((n) => n.isTest), resources, source: 'deep-map-sqlite' }
  } finally { db.close() }
}

/**
 * Route verification over persisted nodes/edges. Returns the same shape the
 * locator uses for its main-candidate ranking. Candidate/heuristic edges are
 * excluded from these paths; only resolved edges may prove reachability.
 */
const navCache = new Map()
/** Shared node/adjacency index per map file, cached by mtime so a single locate
 *  (up to 18 candidates) does not reload the whole graph per candidate. */
function navIndex(dbPath) {
  let mtimeMs = 0
  try { mtimeMs = statSync(dbPath).mtimeMs } catch { return null }
  const cached = navCache.get(dbPath)
  if (cached && cached.mtimeMs === mtimeMs) return cached
  const db = open(dbPath)
  try {
    const all = db.prepare('SELECT * FROM nodes').all()
    const nodes = new Map(all.map((n) => [n.id, n]))
    const byFile = new Map()
    for (const n of all) {
      if (!n.file_id) continue
      if (!byFile.has(n.file_id)) byFile.set(n.file_id, [])
      byFile.get(n.file_id).push(n)
    }
    for (const list of byFile.values()) list.sort((a, b) => (a.start_line || 0) - (b.start_line || 0))
    const incoming = new Map(); const outgoing = new Map()
    for (const edge of db.prepare("SELECT from_id,to_id,kind,confidence FROM edges WHERE to_id IS NOT NULL AND confidence IN ('resolved','resolved_by_adapter')").all()) {
      if (!outgoing.has(edge.from_id)) outgoing.set(edge.from_id, []); outgoing.get(edge.from_id).push(edge)
      if (!incoming.has(edge.to_id)) incoming.set(edge.to_id, []); incoming.get(edge.to_id).push(edge)
    }
    const index = { mtimeMs, nodes, byFile, incoming, outgoing }
    navCache.set(dbPath, index)
    if (navCache.size > 4) navCache.delete(navCache.keys().next().value)
    return index
  } finally { db.close() }
}

export function isEffectNode(n) {
  if (!n) return false
  if (n.kind === 'route' || n.kind === 'http_route') return true
  return (n.kind === 'function' || n.kind === 'symbol' || n.kind === 'method') && /(navigate|route|jump|locate|scroll|focus|open|submit|save|delete|create|update|send|emit|render|refresh|reload|dispatch|redirect)/i.test(n.name || '')
}

export function deepNavigationInfo(dbPath, file, start, end) {
  const index = navIndex(dbPath)
  if (!index) return null
  const list = index.byFile.get(file) || []
  const containing = list.filter((n) => (n.start_line || 1) <= end && (n.end_line || n.start_line || 1) >= start)
  containing.sort((a, b) => ((a.end_line || a.start_line || 1) - (a.start_line || 1)) - ((b.end_line || b.start_line || 1) - (b.start_line || 1)) || (a.start_line || 1) - (b.start_line || 1))
  const node = containing[0] || list[0]
  if (!node) return null
  const { nodes, incoming, outgoing } = index
  const isEvent = (n) => n.kind === 'handler' || (n.kind === 'signal' && /click|activate|trigger|popup|notify/i.test(`${n.name} ${n.signal_name || ''}`))
  const isEffect = isEffectNode
  const paths = (direction, predicate) => {
    const result = []; const queue = [{ id: node.id, path: [], seen: new Set([node.id]) }]
    while (queue.length) {
      const cur = queue.shift(); if (cur.path.length >= 5) continue
      const next = direction === 'out' ? (outgoing.get(cur.id) || []).map((e) => ({ id: e.to_id, e })) : (incoming.get(cur.id) || []).map((e) => ({ id: e.from_id, e }))
      for (const { id, e } of next) {
        const n = nodes.get(id); if (!n || cur.seen.has(id)) continue
        const path = [...cur.path, n]
        if (predicate(n)) { result.push(path); if (result.length >= 6) return result; continue }
        queue.push({ id, path, seen: new Set([...cur.seen, id]) })
      }
    }
    return result
  }
  const label = (n) => `${n.file_id ? `${n.file_id}:${n.start_line || 1} ` : ''}${n.name || n.id}`
  const eventPaths = paths('in', isEvent).map((p) => [...p].reverse()).sort((a, b) => b.reduce((s, n) => s + (/activate|click|press|popup|notify|tap/i.test(n.name || '') ? 2 : 0), 0) - a.reduce((s, n) => s + (/activate|click|press|popup|notify|tap/i.test(n.name || '') ? 2 : 0), 0))
  const effectPaths = paths('out', isEffect)
  return {
    nodeId: node.id, nodeName: node.name, nodeKind: node.kind,
    viaEvent: eventPaths.length > 0, toEffect: effectPaths.length > 0,
    eventPath: eventPaths[0] ? `${[...eventPaths[0], node].map(label).join(' → ')}` : '',
    effectPath: effectPaths[0] ? `${[node, ...effectPaths[0]].map(label).join(' → ')}` : '',
    files: [...new Set([...eventPaths.flat(), ...effectPaths.flat()].map((n) => n.file_id).filter(Boolean))].slice(0, 6),
    source: 'deep-map-sqlite',
  }
}


/**
 * Shared field/resource index ("water valves"): fields read or written by
 * several functions/files. Syntax-level evidence only, never a data-flow proof.
 */
export function deepResources(dbPath, { query = '', limit = 30 } = {}) {
  const db = open(dbPath)
  try {
    const like = `%${String(query || '').toLowerCase()}%`
    const rows = db.prepare(`SELECT n.name AS name, COUNT(DISTINCT e.from_id) AS users, COUNT(DISTINCT f.file_id) AS files,
      SUM(CASE WHEN e.kind='writes_field' THEN 1 ELSE 0 END) AS writes,
      SUM(CASE WHEN e.kind='reads_field' THEN 1 ELSE 0 END) AS reads
      FROM edges e JOIN nodes n ON n.id=e.to_id JOIN nodes f ON f.id=e.from_id
      WHERE e.kind IN ('reads_field','writes_field') AND lower(n.name) LIKE ?
      GROUP BY n.id HAVING users >= 2
      ORDER BY files DESC, users DESC, n.name LIMIT ?`).all(like, Math.max(1, Math.min(100, Number(limit) || 30)))
    return { resources: rows.map((row) => ({ name: row.name, users: row.users, files: row.files, reads: row.reads, writes: row.writes })), source: 'deep-map-sqlite' }
  } finally { db.close() }
}

/** Which functions read or write one field. Evidence stays syntax-level. */
export function deepFieldImpact(dbPath, { field, limit = 30 } = {}) {
  const name = String(field || '').replace(/^field:/, '')
  if (!name) throw new Error('请提供字段名')
  const db = open(dbPath)
  try {
    const rows = db.prepare(`SELECT e.kind AS edge_kind, e.file_id, e.line, e.evidence, n.id AS node_id, n.name, n.kind, n.start_line, n.end_line
      FROM edges e JOIN nodes n ON n.id=e.from_id
      WHERE e.to_id=? AND e.kind IN ('reads_field','writes_field')
      ORDER BY e.kind, e.file_id, e.line LIMIT ?`).all(`field:${name}`, Math.max(1, Math.min(80, Number(limit) || 30)))
    const byUser = new Map()
    for (const row of rows) {
      const direction = row.edge_kind === 'writes_field' ? 'writes' : 'reads'
      const key = `${direction}:${row.node_id}`
      const existing = byUser.get(key)
      if (existing) { existing.occurrences += 1; continue }
      byUser.set(key, { direction, nodeId: row.node_id, kind: row.kind, name: row.name, file: row.file_id || '', line: row.line || row.start_line || 1, endLine: row.end_line || row.line || 1, evidence: row.evidence || '', confidence: 'syntax', occurrences: 1 })
    }
    return { field: name, users: [...byUser.values()], source: 'deep-map-sqlite' }
  } finally { db.close() }
}

/**
 * Evidence-bearing contract hints. These are deliberately labelled hints, not
 * conclusions: a signal may be caught by a C++ connect(), a field may come
 * from an external library or dynamic code. Every hint keeps its file/line.
 */
export function deepContractHints(dbPath, { limit = 24, detail = false } = {}) {
  const db = open(dbPath)
  try {
    const hints = []
    const perKind = Math.max(3, Math.min(40, Number(limit) || 24))
    // Signals with emit sites but no QML onXxx handler connected by the bridge.
    const noHandler = db.prepare(`SELECT n.id AS id, n.name AS name, n.file_id AS file, n.start_line AS line, COUNT(e.id) AS emits
      FROM nodes n JOIN edges e ON e.to_id=n.id AND e.kind='emits'
      WHERE n.kind='qt_signal' AND NOT EXISTS(SELECT 1 FROM edges c WHERE c.from_id=n.id AND c.kind='connects')
      GROUP BY n.id ORDER BY emits DESC, n.name LIMIT ?`).all(perKind)
    for (const row of noHandler) hints.push({
      kind: 'qt_signal_without_handler', confidence: 'hint', name: row.name, file: row.file || '', line: row.line || 1, nodeId: row.id, count: row.emits,
      detail: `有 ${row.emits} 处 emit，但地图里没有 QML onXxx 处理函数；可能由 C++ connect() 或属性绑定接住，请核实。`,
    })
    // Shared fields that only have readers (no writer found in syntax).
    const readOnly = db.prepare(`SELECT n.name AS name, COUNT(DISTINCT e.from_id) AS users, COUNT(DISTINCT e.file_id) AS files
      FROM edges e JOIN nodes n ON n.id=e.to_id
      WHERE e.kind IN ('reads_field','writes_field')
      GROUP BY n.id
      HAVING SUM(CASE WHEN e.kind='writes_field' THEN 1 ELSE 0 END)=0 AND COUNT(DISTINCT e.from_id)>=3
      ORDER BY users DESC, files DESC LIMIT ?`).all(perKind)
    for (const row of readOnly) hints.push({
      kind: 'field_read_without_writer', confidence: 'hint', name: row.name, count: row.users,
      detail: `有 ${row.users} 个函数、${row.files} 个文件读这个字段，但语法层没找到写入处；可能是外部数据/动态赋值，也可能是漏覆盖。`,
    })
    const writeOnly = db.prepare(`SELECT n.name AS name, COUNT(DISTINCT e.from_id) AS users, COUNT(DISTINCT e.file_id) AS files
      FROM edges e JOIN nodes n ON n.id=e.to_id
      WHERE e.kind IN ('reads_field','writes_field')
      GROUP BY n.id
      HAVING SUM(CASE WHEN e.kind='reads_field' THEN 1 ELSE 0 END)=0 AND COUNT(DISTINCT e.from_id)>=2
      ORDER BY users DESC, files DESC LIMIT ?`).all(perKind)
    for (const row of writeOnly) hints.push({
      kind: 'field_written_without_reader', confidence: 'hint', name: row.name, count: row.users,
      detail: `有 ${row.users} 个函数写这个字段，但地图里没有读取者；可能是给外部 UI/库消费，或确实无人使用。`,
    })
    // Config / environment keys: only reads or only writes (syntax-level).
    const configReads = db.prepare(`SELECT n.name AS name, COUNT(DISTINCT e.from_id) AS users
      FROM edges e JOIN nodes n ON n.id=e.to_id
      WHERE e.kind IN ('reads_config','writes_config')
      GROUP BY n.id
      HAVING SUM(CASE WHEN e.kind='writes_config' THEN 1 ELSE 0 END)=0 AND COUNT(DISTINCT e.from_id)>=1
      ORDER BY users DESC, n.name LIMIT ?`).all(perKind)
    for (const row of configReads) hints.push({ kind: 'config_read_without_writer', confidence: 'hint', name: row.name, count: row.users, detail: `有 ${row.users} 个函数读配置键 ${row.name}，但语法层没找到写入处（常为环境变量，正常）。` })
    const configWrites = db.prepare(`SELECT n.name AS name, COUNT(DISTINCT e.from_id) AS users
      FROM edges e JOIN nodes n ON n.id=e.to_id
      WHERE e.kind IN ('reads_config','writes_config')
      GROUP BY n.id
      HAVING SUM(CASE WHEN e.kind='reads_config' THEN 1 ELSE 0 END)=0 AND COUNT(DISTINCT e.from_id)>=1
      ORDER BY users DESC, n.name LIMIT ?`).all(perKind)
    for (const row of configWrites) hints.push({ kind: 'config_written_without_reader', confidence: 'hint', name: row.name, count: row.users, detail: `有 ${row.users} 个函数写配置键 ${row.name}，但地图里没找到读取者。` })
    for (const row of db.prepare("SELECT kind,detail,file_id FROM gaps WHERE kind IN ('http_route_without_caller','http_call_unknown_route') ORDER BY id LIMIT ?").all(perKind * 2)) {
      hints.push({ kind: row.kind, confidence: 'hint', name: String(row.detail || '').split(/[ @:]/)[0], file: row.file_id || '', detail: row.detail })
    }
    const byKind = {}
    for (const hint of hints) byKind[hint.kind] = (byKind[hint.kind] || 0) + 1
    const total = hints.length
    if (detail) return { hints, counts: byKind, total, source: 'deep-map-sqlite' }
    // Default payload is bounded: full counts + a small per-kind sample, no long
    // detail templates. Call detail:true (or a larger limit) to inspect further.
    const kinds = Object.keys(byKind)
    const perKindSample = Math.max(1, Math.floor(Math.max(1, Number(limit) || 24) / Math.max(1, kinds.length)))
    const seen = {}
    const sample = []
    for (const hint of hints) {
      seen[hint.kind] = (seen[hint.kind] || 0) + 1
      if (seen[hint.kind] > perKindSample) continue
      if (sample.length >= Math.max(1, Number(limit) || 24)) break
      sample.push({ kind: hint.kind, name: hint.name, file: hint.file || '', line: hint.line || 1, count: hint.count })
    }
    return { counts: byKind, total, sample, source: 'deep-map-sqlite' }
  } finally { db.close() }
}

/** Query historical `regressed` change feedback entries that overlap any of `files`. */
export function deepPastRegressions(dbPath, files = [], limit = 6) {
  const wanted = new Set((Array.isArray(files) ? files : []).map((f) => String(f || '').replace(/\\/g, '/').replace(/^\.\//, '').trim()).filter(Boolean))
  if (!dbPath || !existsSync(dbPath) || !wanted.size) return []
  let db
  try {
    db = open(dbPath)
    const rows = db.prepare("SELECT ts, files_json, description, note FROM change_feedback WHERE verdict='regressed' ORDER BY id DESC LIMIT 50").all()
    const hits = []
    for (const row of rows) {
      let arr = []
      try { arr = JSON.parse(row.files_json || '[]') } catch {}
      const overlap = (Array.isArray(arr) ? arr : []).filter((f) => wanted.has(String(f).replace(/\\/g, '/').replace(/^\.\//, '').trim()))
      if (!overlap.length) continue
      hits.push({ ts: row.ts || '', files: overlap, description: row.description || '', note: row.note || '' })
      if (hits.length >= limit) break
    }
    return hits
  } catch { return [] }
  finally { try { db?.close() } catch {} }
}

/**
 * 改动后的「安全体检」：给一组改动文件，回风险等级、上游/下游、受影响测试、
 * 共享水闸、历史回归预警与建议检查项。只依据地图，不保证行为正确。
 */
export function deepVerifyChange(dbPath, { files = [], description = '', limit = 40 } = {}) {
  const clean = [...new Set((Array.isArray(files) ? files : [files]).map((file) => String(file || '').replace(/\\/g, '/').replace(/^\.\//, '').trim()).filter(Boolean))]
  if (!clean.length) throw new Error('请提供至少一个改动文件路径（相对项目根目录）')
  const db = open(dbPath)
  let present = []; let missing = []
  try {
    const rows = db.prepare(`SELECT file_id, COUNT(*) AS nodes FROM nodes WHERE file_id IN (${clean.map(() => '?').join(',')}) GROUP BY file_id`).all(...clean)
    const byFile = new Map(rows.map((row) => [row.file_id, row.nodes]))
    present = clean.filter((file) => byFile.has(file)).map((file) => ({ file, nodes: byFile.get(file) }))
    missing = clean.filter((file) => !byFile.has(file))
  } finally { db.close() }
  const pastRegressions = deepPastRegressions(dbPath, clean, 6)
  const warnings = []
  if (missing.length) warnings.push(`地图里没有这些文件的节点：${missing.join(', ')}（新文件或已删除？先更新地图）`)
  if (pastRegressions.length) warnings.push(`历史回归预警：这些文件此前出现过 ${pastRegressions.length} 次改坏/回退记录，动手前务必先看 pastRegressions！`)
  if (!present.length) return { projectId: '', files: clean, present, missing, risk: pastRegressions.length ? 'medium' : 'unknown', summary: '地图里找不到这些文件，无法评估影响；请先更新地图。', upstream: [], downstream: [], tests: [], resources: [], pastRegressions, warnings, checks: ['先更新代码地图'], description }
  const impact = deepImpact(dbPath, { files: present.map((item) => item.file), limit: Math.max(20, Math.min(80, limit)) })
  const upstream = impact.upstream || []; const downstream = impact.downstream || []; const tests = impact.tests || []
  const highSignal = upstream.filter((node) => node.kind === 'signal' || node.kind === 'qt_signal' || node.kind === 'http_route' || node.kind === 'route').length
  let risk = 'low'
  if (upstream.length > 25 || highSignal > 3) risk = 'high'
  else if (upstream.length > 8 || tests.length === 0 || highSignal > 0 || pastRegressions.length > 0) risk = 'medium'
  if (tests.length === 0) warnings.push('地图里没有找到直接覆盖这些文件的测试（不代表一定没有测试）')
  const checks = []
  checks.push(`先读改动文件里的具体函数/节点，再根据 upstream 列表核对调用者`)
  if (pastRegressions.length) checks.push(`优先复查历史回归记录：${pastRegressions.map((r) => r.description || r.note || r.files.join(',')).slice(0, 3).join('；')}`)
  if (upstream.length) checks.push(`上游有 ${upstream.length} 个节点可能受影响：优先核对 ${upstream.slice(0, 6).map((node) => node.name).join('、')}`)
  if (downstream.length) checks.push(`下游 ${downstream.length} 个节点可能依赖这些文件当前行为`)
  if (tests.length) checks.push(`建议运行这些测试/相关测试文件：${[...new Set(tests.slice(0, 8).map((node) => node.file))].join('、')}`)
  else checks.push('没有找到直接测试：至少手工走一遍改动点涉及的主流程，或补一个最小回归测试')
  if (impact.resources?.length) checks.push(`共享字段（水闸）可能被跨文件影响：${impact.resources.slice(0, 6).map((item) => item.name).join('、')}`)
  const summary = `改动 ${present.length} 个文件：上游 ${upstream.length}、下游 ${downstream.length}、直接相关测试 ${tests.length}；风险 ${risk}。${upstream.length > 25 ? '影响面较大，建议分批改并逐项验证。' : '仍需实际读源码与运行测试确认。'}`
  return { projectId: '', files: clean, present, missing, risk, summary, upstream: upstream.slice(0, 24), downstream: downstream.slice(0, 24), tests: tests.slice(0, 16), resources: impact.resources || [], pastRegressions, warnings, checks, description, source: 'deep-map-sqlite' }
}
