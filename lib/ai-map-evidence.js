/**
 * Extract bounded, file:line-grounded architecture evidence directly from the
 * persisted SQLite deep map so AI Wiki pages & cards see real cross-module
 * topology, routes, water valves, HTTP contracts and config keys.
 */
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

function moduleOf(fileId) {
  const parts = String(fileId || '').split('/').filter(Boolean)
  if (parts.length <= 1) return '.'
  if (parts.length >= 3 && ['src', 'lib', 'app', 'packages', 'services', 'internal', 'cmd'].includes(parts[0])) {
    return `${parts[0]}/${parts[1]}`
  }
  return parts[0]
}

export function buildDeepMapEvidence(dbPath, { focusModule = '' } = {}) {
  if (!dbPath || !existsSync(dbPath)) return null
  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const nodeCount = db.prepare('SELECT COUNT(*) AS n FROM nodes').get()?.n || 0
    if (!nodeCount) return null

    const edgeCount = db.prepare('SELECT COUNT(*) AS n FROM edges').get()?.n || 0
    const fileRows = db.prepare("SELECT file_id, language FROM files WHERE status='ok'").all()

    // 1. Cross-module resolved call dependencies
    const depRows = db.prepare(`
      SELECT nf.file_id AS from_file, nt.file_id AS to_file, COUNT(*) AS cnt
      FROM edges e
      JOIN nodes nf ON nf.id = e.from_id
      JOIN nodes nt ON nt.id = e.to_id
      WHERE e.kind IN ('calls','emits','connects','routes_to')
        AND e.confidence IN ('resolved','resolved_by_adapter')
        AND nf.file_id <> '' AND nt.file_id <> ''
      GROUP BY nf.file_id, nt.file_id
    `).all()
    const modEdges = new Map()
    for (const row of depRows) {
      const fromMod = moduleOf(row.from_file)
      const toMod = moduleOf(row.to_file)
      if (fromMod === toMod) continue
      const key = `${fromMod} -> ${toMod}`
      modEdges.set(key, (modEdges.get(key) || 0) + Number(row.cnt || 1))
    }
    const moduleRelations = [...modEdges.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 30)
      .map(([key, count]) => {
        const [fromModule, toModule] = key.split(' -> ')
        return { fromModule, toModule, kind: 'depends_on', count, reason: `深度地图检测到 ${count} 条已解析跨模块调用`, origin: 'map' }
      })

    // 2. High fan-in core symbols (most referenced hubs)
    const hubRows = db.prepare(`
      SELECT n.name, n.kind, n.file_id, n.start_line, COUNT(DISTINCT e.from_id) AS callers
      FROM edges e
      JOIN nodes n ON n.id = e.to_id
      WHERE e.kind IN ('calls','emits','connects')
        AND e.confidence IN ('resolved','resolved_by_adapter')
        AND n.file_id <> ''
      GROUP BY n.id
      ORDER BY callers DESC, n.file_id
      LIMIT 16
    `).all()

    // 3. Key deterministic routes
    let routes = []
    try { routes = db.prepare('SELECT title FROM routes ORDER BY length(steps_json) DESC LIMIT 10').all().map((r) => r.title) } catch {}

    // 4. Shared fields (water valves)
    const valves = db.prepare(`
      SELECT n.name, COUNT(DISTINCT e.from_id) AS users, COUNT(DISTINCT f.file_id) AS files,
        SUM(CASE WHEN e.kind='writes_field' THEN 1 ELSE 0 END) AS writes,
        SUM(CASE WHEN e.kind='reads_field' THEN 1 ELSE 0 END) AS reads
      FROM edges e
      JOIN nodes n ON n.id = e.to_id
      JOIN nodes f ON f.id = e.from_id
      WHERE e.kind IN ('reads_field','writes_field')
      GROUP BY n.id HAVING files >= 2
      ORDER BY files DESC, users DESC
      LIMIT 10
    `).all()

    // 5. HTTP routes & config keys
    let httpRoutes = []
    try { httpRoutes = db.prepare('SELECT method, path, file_id, line FROM http_routes ORDER BY path LIMIT 20').all() } catch {}
    let configKeys = []
    try {
      configKeys = db.prepare(`
        SELECT n.name, COUNT(DISTINCT e.file_id) AS files
        FROM edges e JOIN nodes n ON n.id = e.to_id
        WHERE e.kind IN ('reads_config','writes_config')
        GROUP BY n.id ORDER BY files DESC, n.name LIMIT 12
      `).all()
    } catch {}

    const lines = [`DEEP CODE MAP SUMMARY: files=${fileRows.length} nodes=${nodeCount} edges=${edgeCount}`]
    if (moduleRelations.length) {
      lines.push('\nCROSS-MODULE DEPENDENCIES (resolved calls only)')
      for (const rel of moduleRelations.slice(0, 18)) lines.push(`- ${rel.fromModule} -> ${rel.toModule} (${rel.count} calls)`)
    }
    if (hubRows.length) {
      lines.push('\nCORE HUB SYMBOLS (high fan-in)')
      for (const h of hubRows) lines.push(`- ${h.kind} ${h.name} @ ${h.file_id}:${h.start_line} (callers=${h.callers})`)
    }
    if (routes.length) {
      lines.push('\nVERIFIED EVENT->EFFECT ROUTES')
      for (const r of routes.slice(0, 8)) lines.push(`- ${r}`)
    }
    if (valves.length) {
      lines.push('\nSHARED STATE FIELDS ("WATER VALVES")')
      for (const v of valves) lines.push(`- field ${v.name}: ${v.files} files, ${v.users} funcs (reads=${v.reads}, writes=${v.writes})`)
    }
    if (httpRoutes.length) {
      lines.push('\nHTTP ROUTES')
      for (const r of httpRoutes) lines.push(`- ${r.method} ${r.path} @ ${r.file_id}:${r.line}`)
    }
    if (configKeys.length) {
      lines.push('\nCONFIG / ENV KEYS')
      for (const c of configKeys) lines.push(`- ${c.name} (${c.files} files)`)
    }

    const coreFiles = [...new Set([
      ...hubRows.map((h) => h.file_id),
      ...httpRoutes.map((r) => r.file_id),
    ].filter((f) => f && (!focusModule || f.startsWith(focusModule + '/') || moduleOf(f) === focusModule)))].slice(0, 8)

    const structureHash = createHash('sha1').update(JSON.stringify({
      modules: [...new Set(fileRows.map((f) => moduleOf(f.file_id)))].sort(),
      relations: moduleRelations.map((r) => `${r.fromModule}->${r.toModule}`),
      httpRoutes: httpRoutes.map((r) => `${r.method} ${r.path}`),
      configKeys: configKeys.map((c) => c.name),
    })).digest('hex').slice(0, 16)

    return {
      text: lines.join('\n').slice(0, 6500),
      structureHash,
      moduleRelations,
      coreFiles,
      stats: { files: fileRows.length, nodes: nodeCount, edges: edgeCount, httpRoutes: httpRoutes.length, valves: valves.length },
    }
  } catch {
    return null
  } finally {
    try { db?.close() } catch {}
  }
}
