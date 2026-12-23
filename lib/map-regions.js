/**
 * 从粗到细的「地址层级」：项目 → 子系统 → 目录 → 文件 → 节点。
 *
 * 全部由深图事实确定性推导（文件路径、node kind），不调用模型，也不允许
 * 前端改名 —— 地名是生成数据。后续可以叠加模型命名的区域名，但必须回引节点。
 */
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const SUBSYSTEM_TITLES = {
  'client-qt': '客户端 · client-qt',
  server: '服务端 · server',
  scripts: '脚本 · scripts',
  docs: '文档 · docs',
  tests: '测试 · tests',
  test: '测试 · test',
  web: '网页端 · web',
  frontend: '前端 · frontend',
  backend: '后端 · backend',
  src: '源码 · src',
  lib: '库 · lib',
  tools: '工具 · tools',
  config: '配置 · config',
  configs: '配置 · configs',
  migrations: '数据库迁移',
  android: '安卓 · android',
  ios: 'iOS',
  desktop: '桌面端 · desktop',
}

function humanDir(seg) {
  if (SUBSYSTEM_TITLES[seg]) return SUBSYSTEM_TITLES[seg]
  return seg
}

function splitFile(fileId) {
  const parts = String(fileId || '').split('/').filter(Boolean)
  return { dirs: parts.slice(0, -1), base: parts.at(-1) || fileId }
}

/**
 * Rebuild the deterministic region tree for a map database.
 * Levels: 1 project → 2 subsystem → 3 directory → 4 file → (node kinds给上层用)
 */
export function buildRegions(db) {
  const insert = db.prepare('INSERT OR REPLACE INTO regions(id,parent_id,level,title,summary,confidence,evidence) VALUES(?,?,?,?,?,?,?)')
  const attach = db.prepare('INSERT OR IGNORE INTO node_regions(node_id,region_id,role) VALUES(?,?,?)')
  db.exec('DELETE FROM node_regions; DELETE FROM regions;')
  insert.run('region:project', null, 1, '项目', '从粗到细的地址树根（由地图事实生成，只读）', 'derived', 'files')
  const files = db.prepare("SELECT file_id FROM files WHERE status='ok' ORDER BY file_id").all().map((row) => row.file_id)
  const dirRegions = new Map()
  function ensureDir(dirPath, level, parentId) {
    if (dirRegions.has(dirPath)) return dirRegions.get(dirPath)
    const id = `region:dir:${dirPath}`
    insert.run(id, parentId, Math.min(5, level), humanDir(dirPath.split('/').at(-1)), `目录 ${dirPath}`, 'derived', 'path')
    dirRegions.set(dirPath, id)
    return id
  }
  for (const fileId of files) {
    const { dirs, base } = splitFile(fileId)
    let parent = 'region:project'
    if (dirs.length === 0) {
      parent = 'region:dir:__root__'
      if (!dirRegions.has('__root__')) { insert.run(parent, 'region:project', 2, '根目录文件', '项目根目录下的文件', 'derived', 'path'); dirRegions.set('__root__', parent) }
    } else {
      for (let depth = 0; depth < dirs.length; depth++) {
        const dirPath = dirs.slice(0, depth + 1).join('/')
        parent = ensureDir(dirPath, 2 + Math.min(depth, 3), parent)
      }
    }
    const fileRegion = `region:file:${fileId}`
    insert.run(fileRegion, parent, 6, base, fileId, 'derived', 'file')
    dirRegions.set(`file:${fileId}`, fileRegion)
  }
  // Attach each node to the deepest region: its file region.
  const nodes = db.prepare('SELECT id,file_id,kind FROM nodes').all()
  for (const node of nodes) {
    let regionId = null
    if (node.file_id && dirRegions.has(`file:${node.file_id}`)) regionId = dirRegions.get(`file:${node.file_id}`)
    else if (node.kind === 'field') regionId = 'region:shared:fields'
    else if (node.kind === 'route') regionId = 'region:shared:routes'
    if (regionId) attach.run(node.id, regionId, node.kind === 'field' || node.kind === 'route' ? 'member' : 'member')
  }
  // Shared-resource buckets (file-less nodes).
  insert.run('region:shared', 'region:project', 2, '共享资源（水闸）', '跨文件共享的字段、路由目标等', 'derived', 'nodes')
  insert.run('region:shared:fields', 'region:shared', 9, '共享字段', 'field:<name> 节点（reads/writes 边）', 'derived', 'field nodes')
  insert.run('region:shared:routes', 'region:shared', 10, '路由目标', 'Router.makeTarget 产生的 route:* 节点', 'derived', 'route nodes')
  db.prepare("UPDATE regions SET summary = summary || '' WHERE 1=1").run()
  return { regions: db.prepare('SELECT COUNT(*) AS n FROM regions').get().n, links: db.prepare('SELECT COUNT(*) AS n FROM node_regions').get().n }
}

function open(dbPath) { return new DatabaseSync(dbPath, { readOnly: true }) }

/** Region tree (children of a region, with node counts). */
export function deepRegionTree(dbPath, { rootId = 'region:project', limit = 200 } = {}) {
  const db = open(dbPath)
  try {
    const root = db.prepare('SELECT * FROM regions WHERE id=?').get(rootId)
    if (!root) throw new Error('没有这个区域')
    const all = db.prepare('SELECT id,parent_id FROM regions').all()
    const childrenMap = new Map()
    for (const row of all) { if (!childrenMap.has(row.parent_id)) childrenMap.set(row.parent_id, []); childrenMap.get(row.parent_id).push(row.id) }
    const direct = new Map(db.prepare('SELECT region_id, COUNT(*) AS n FROM node_regions GROUP BY region_id').all().map((row) => [row.region_id, row.n]))
    const totalCache = new Map()
    const totalNodes = (id) => {
      if (totalCache.has(id)) return totalCache.get(id)
      let sum = direct.get(id) || 0
      for (const child of childrenMap.get(id) || []) sum += totalNodes(child)
      totalCache.set(id, sum); return sum
    }
    const rows = db.prepare(`SELECT r.*, (SELECT COUNT(*) FROM node_regions nr WHERE nr.region_id=r.id) AS direct_nodes
      FROM regions r WHERE r.parent_id=? ORDER BY r.level, r.title LIMIT ?`).all(rootId, Math.max(1, Math.min(500, limit)))
    const children = rows.map((row) => ({ id: row.id, title: row.title, level: row.level, parentId: row.parent_id, summary: row.summary || '', nodes: row.direct_nodes || 0, subtreeNodes: totalNodes(row.id) }))
    return { region: { id: root.id, title: root.title, level: root.level, parentId: root.parent_id, summary: root.summary || '', subtreeNodes: totalNodes(root.id) }, children, source: 'deep-map-sqlite' }
  } finally { db.close() }
}

/** Address path (root → leaf) for a node or for a file/symbol. */
export function deepAddress(dbPath, { nodeId = '', file = '', symbol = '' } = {}) {
  const db = open(dbPath)
  try {
    let node = null
    if (nodeId) node = db.prepare('SELECT id,name,kind,file_id,start_line,end_line FROM nodes WHERE id=?').get(nodeId)
    if (!node && file) {
      if (symbol) node = db.prepare('SELECT id,name,kind,file_id,start_line,end_line FROM nodes WHERE file_id=? AND name=? ORDER BY start_line LIMIT 1').get(file, symbol)
      if (!node) node = db.prepare('SELECT id,name,kind,file_id,start_line,end_line FROM nodes WHERE file_id=? ORDER BY start_line LIMIT 1').get(file)
    }
    if (!node) throw new Error('没有找到对应的代码节点；请提供 nodeId 或 file（+symbol）')
    const region = db.prepare('SELECT region_id FROM node_regions WHERE node_id=? LIMIT 1').get(node.id)?.region_id || (node.file_id ? `region:file:${node.file_id}` : null)
    const pathRows = []
    let cursor = region
    while (cursor) {
      const row = db.prepare('SELECT id,parent_id,level,title FROM regions WHERE id=?').get(cursor)
      if (!row) break
      pathRows.unshift({ id: row.id, title: row.title, level: row.level })
      cursor = row.parent_id
    }
    const routes = db.prepare("SELECT id,title,from_node,to_node,steps_json FROM routes WHERE from_node=? OR to_node=? ORDER BY length(title) DESC LIMIT 8").all(node.id, node.id)
      .map((row) => ({ id: row.id, title: row.title, steps: (() => { try { return JSON.parse(row.steps_json || '[]') } catch { return [] } })() }))
    return { node: { id: node.id, name: node.name, kind: node.kind, fileId: node.file_id || '', startLine: node.start_line, endLine: node.end_line }, address: pathRows.map((row) => row.title), regions: pathRows, routes, source: 'deep-map-sqlite' }
  } finally { db.close() }
}

/** Search region titles (read-only, includes node counts). */
export function deepRegionSearch(dbPath, query, { limit = 20 } = {}) {
  const db = open(dbPath)
  try {
    const like = `%${String(query || '').toLowerCase()}%`
    const rows = db.prepare(`SELECT r.id,r.title,r.level,r.parent_id,(SELECT COUNT(*) FROM node_regions nr WHERE nr.region_id=r.id) AS nodes
      FROM regions r WHERE lower(r.title) LIKE ? OR lower(r.summary) LIKE ? ORDER BY r.level LIMIT ?`).all(like, like, Math.max(1, Math.min(50, limit)))
    return rows.map((row) => ({ id: row.id, title: row.title, level: row.level, parentId: row.parent_id, nodes: row.nodes }))
  } finally { db.close() }
}

/** List persisted named routes (built by buildRoutes), optionally filtered by text. */
export function deepRoutes(dbPath, { query = '', limit = 10 } = {}) {
  const db = open(dbPath)
  try {
    const like = `%${String(query || '').toLowerCase()}%`
    const rows = db.prepare('SELECT id,title,from_node,to_node,steps_json,confidence FROM routes WHERE lower(title) LIKE ? ORDER BY length(steps_json) DESC LIMIT ?').all(like, Math.max(1, Math.min(60, limit)))
    return rows.map((row) => ({ id: row.id, title: row.title, from: row.from_node, to: row.to_node, confidence: row.confidence, steps: (() => { try { return JSON.parse(row.steps_json || '[]') } catch { return [] } })() }))
  } finally { db.close() }
}

function humanName(name) {
  return String(name || '').replace(/^on(:)?/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim() || String(name || '')
}

/**
 * Persist readable route names from event-entry nodes along resolved edges.
 * Deterministic, no LLM: title is the chain of names (e.g. on:activated → navigate → …).
 */
export function buildRoutes(db) {
  db.exec('DELETE FROM routes')
  const nodes = new Map(db.prepare('SELECT id,name,kind,file_id FROM nodes').all().map((row) => [row.id, row]))
  const outgoing = new Map()
  for (const edge of db.prepare("SELECT from_id,to_id,kind,confidence FROM edges WHERE to_id IS NOT NULL AND confidence IN ('resolved','resolved_by_adapter') AND kind IN ('calls','emits','connects','routes_to')").all()) {
    if (!outgoing.has(edge.from_id)) outgoing.set(edge.from_id, [])
    outgoing.get(edge.from_id).push(edge)
  }
  const isEntry = (node) => node && (node.kind === 'handler' || (node.kind === 'signal' && /^(?:on|.*(?:Changed|Requested))/.test(node.name || '')) || /^on[:_]|^on[A-Z]/.test(node.name || ''))
  const isEffect = (node) => node && ['function', 'method', 'route'].includes(node.kind) && !isEntry(node)
  const insert = db.prepare('INSERT OR REPLACE INTO routes(id,title,from_node,to_node,steps_json,confidence,evidence) VALUES(?,?,?,?,?,?,?)')
  const candidates = [...nodes.values()].filter((node) => isEntry(node) && node.kind !== 'signal').slice(0, 400)
  let made = 0
  for (const start of candidates) {
    const queue = [{ id: start.id, path: [start.id] }]
    const seen = new Set([start.id])
    let best = null
    while (queue.length) {
      const cur = queue.shift()
      if (cur.path.length > 1) {
        const node = nodes.get(cur.id)
        if (isEffect(node) && (!best || cur.path.length > best.length)) best = cur.path
      }
      if (cur.path.length >= 5) continue
      for (const edge of outgoing.get(cur.id) || []) {
        if (seen.has(edge.to_id)) continue
        seen.add(edge.to_id); queue.push({ id: edge.to_id, path: [...cur.path, edge.to_id] })
      }
    }
    if (!best || best.length < 2) continue
    const chain = best.map((id) => nodes.get(id)?.name || id)
    const title = `${humanName(start.name)}：${chain.slice(1).map(humanName).join(' → ')}`
    insert.run(`route-path:${start.id}`, title, start.id, best.at(-1), JSON.stringify(best), 'derived', 'deterministic graph walk')
    made += 1
  }
  return { routes: made }
}
