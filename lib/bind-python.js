/**
 * Python cross-file import parsing and call binding (`import a.b`, `from a.b import c as d`, relative `.sub`).
 * Only unique declarations in the resolved first-party module become `resolved`.
 */
import path from 'node:path'

/** Parse Python import statements into [{module, alias, imported, line}]. */
export function parsePythonImports(source) {
  const out = []
  const lines = String(source || '').split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].replace(/#.*$/, '').trim()
    if (!line) continue
    const fromMatch = line.match(/^from\s+(\.+[\w.]*|[\w.]+)\s+import\s+(.+)$/)
    if (fromMatch) {
      const mod = fromMatch[1].trim()
      const rest = fromMatch[2].replace(/[()]/g, '').trim()
      if (rest === '*') continue
      for (const part of rest.split(',')) {
        const cleaned = part.trim()
        if (!cleaned) continue
        const asMatch = cleaned.match(/^([A-Za-z_]\w*)\s+as\s+([A-Za-z_]\w*)$/)
        if (asMatch) out.push({ module: mod, alias: asMatch[2], imported: asMatch[1], line: i + 1 })
        else if (/^[A-Za-z_]\w*$/.test(cleaned)) out.push({ module: mod, alias: cleaned, imported: cleaned, line: i + 1 })
      }
      continue
    }
    const impMatch = line.match(/^import\s+(.+)$/)
    if (impMatch) {
      for (const part of impMatch[1].split(',')) {
        const cleaned = part.trim()
        if (!cleaned) continue
        const asMatch = cleaned.match(/^([\w.]+)\s+as\s+([A-Za-z_]\w*)$/)
        if (asMatch) out.push({ module: asMatch[1], alias: asMatch[2], imported: '*', line: i + 1 })
        else if (/^[\w.]+$/.test(cleaned)) {
          const alias = cleaned.split('.')[0]
          out.push({ module: cleaned, alias, imported: '*', line: i + 1 })
          if (cleaned.includes('.')) out.push({ module: cleaned, alias: cleaned.split('.').at(-1), imported: '*', line: i + 1 })
        }
      }
    }
  }
  return out
}

function resolvePythonModule(fromFile, moduleSpec, knownFiles) {
  let relBase = ''
  if (moduleSpec.startsWith('.')) {
    const dots = moduleSpec.match(/^\.+/)[0].length
    const rest = moduleSpec.slice(dots)
    let dir = path.posix.dirname(fromFile)
    if (dir === '.') dir = ''
    for (let d = 1; d < dots; d += 1) dir = path.posix.dirname(dir)
    if (dir === '.') dir = ''
    const restPath = rest ? rest.replace(/\./g, '/') : ''
    relBase = restPath ? (dir ? `${dir}/${restPath}` : restPath) : dir
  } else {
    relBase = moduleSpec.replace(/\./g, '/')
  }
  const clean = relBase.replace(/^\/+|\/+$/g, '')
  const candidates = clean ? [`${clean}.py`, `${clean}/__init__.py`] : []
  // Also allow package roots inside `src/` or `app/` when repo uses src-layout.
  if (clean && !moduleSpec.startsWith('.')) {
    candidates.push(`src/${clean}.py`, `src/${clean}/__init__.py`, `app/${clean}.py`, `app/${clean}/__init__.py`)
  }
  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) return candidate
  }
  return null
}

/** Upgrade Python unresolved/candidate call edges using parsed imports. */
export function bindPythonImports(db) {
  const pyFiles = db.prepare("SELECT file_id FROM files WHERE language='python' AND status='ok'").all().map((r) => r.file_id)
  if (!pyFiles.length) return { resolved: 0, ambiguous: 0 }
  const knownFiles = new Set(pyFiles)

  const defs = db.prepare("SELECT id,name,file_id FROM nodes WHERE language='python' AND kind IN ('function','method','class')").all()
  const byFileName = new Map()
  for (const d of defs) {
    const key = `${d.file_id}\u0000${d.name}`
    if (!byFileName.has(key)) byFileName.set(key, [])
    byFileName.get(key).push(d)
  }

  const importsByFile = new Map()
  for (const row of db.prepare("SELECT file_id,module,alias FROM imports WHERE language='python'").all()) {
    if (!importsByFile.has(row.file_id)) importsByFile.set(row.file_id, new Map())
    const [mod, imported = row.alias] = String(row.module || '').split('\u0000')
    importsByFile.get(row.file_id).set(row.alias, { mod, imported })
  }

  const updateEdge = db.prepare("UPDATE edges SET to_id=?, kind='calls', confidence='resolved', evidence=? WHERE id=?")
  const clearGap = db.prepare("DELETE FROM gaps WHERE file_id=? AND kind IN ('ambiguous_call','unresolved_symbol') AND detail LIKE ?")
  const pending = db.prepare("SELECT id,callee,qualifier,file_id,line FROM edges WHERE kind IN ('unresolved_call','candidate_call')").all()

  let resolved = 0
  let ambiguous = 0
  for (const edge of pending) {
    if (!knownFiles.has(edge.file_id)) continue
    const fileImports = importsByFile.get(edge.file_id)
    if (!fileImports) continue
    let binding = null
    let targetSymbol = edge.callee
    if (edge.qualifier && fileImports.has(edge.qualifier)) {
      binding = fileImports.get(edge.qualifier)
      targetSymbol = edge.callee
    } else if (!edge.qualifier && fileImports.has(edge.callee)) {
      binding = fileImports.get(edge.callee)
      targetSymbol = binding.imported === '*' ? edge.callee : binding.imported
    }
    if (!binding) continue
    let targetFile = resolvePythonModule(edge.file_id, binding.mod, knownFiles)
    // Support `from pkg import submod` followed by `submod.fn()`
    if (!targetFile && binding.imported && binding.imported !== '*') {
      const subMod = binding.mod.endsWith('.') ? `${binding.mod}${binding.imported}` : `${binding.mod}.${binding.imported}`
      targetFile = resolvePythonModule(edge.file_id, subMod, knownFiles)
      if (targetFile && edge.qualifier) targetSymbol = edge.callee
    }
    if (!targetFile) continue
    const candidates = byFileName.get(`${targetFile}\u0000${targetSymbol}`) || []
    if (candidates.length === 1) {
      updateEdge.run(candidates[0].id, `python import ${binding.mod} → ${targetSymbol}`, edge.id)
      clearGap.run(edge.file_id, `${edge.callee} @ line ${edge.line}:%`)
      resolved += 1
    } else if (candidates.length > 1) {
      ambiguous += 1
    }
  }
  return { resolved, ambiguous }
}
