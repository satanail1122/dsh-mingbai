/**
 * JS/TS cross-file import parsing and call binding (ES modules + CommonJS + tsconfig paths).
 * Only unambiguous imports pointing to a unique first-party declaration become `resolved`.
 */
import path from 'node:path'

const JS_TS_EXTS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs']

/** Parse ES module imports and CommonJS require bindings from JS/TS source. */
export function parseJsTsImports(source) {
  const out = []
  const text = String(source || '')
  const lines = text.split('\n')

  // Track multi-line `import { ... } from '...'` blocks cleanly.
  const importBlockRe = /\bimport\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g
  for (const match of text.matchAll(importBlockRe)) {
    const spec = match[1].trim()
    const mod = match[2].trim()
    if (!mod) continue
    const line = text.slice(0, match.index).split('\n').length
    // Namespace import: import * as ns from './mod'
    const nsMatch = spec.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/)
    if (nsMatch) out.push({ module: mod, alias: nsMatch[1], imported: '*', line })
    // Named imports: { foo, bar as baz }
    const braceMatch = spec.match(/\{([\s\S]*?)\}/)
    if (braceMatch) {
      for (const part of braceMatch[1].split(',')) {
        const cleaned = part.replace(/\btype\s+/, '').trim()
        if (!cleaned) continue
        const asMatch = cleaned.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/)
        if (asMatch) out.push({ module: mod, alias: asMatch[2], imported: asMatch[1], line })
        else if (/^[A-Za-z_$][\w$]*$/.test(cleaned)) out.push({ module: mod, alias: cleaned, imported: cleaned, line })
      }
    }
    // Default import: import Foo from './mod' or import Foo, { bar } from './mod'
    const beforeBrace = spec.replace(/\{[\s\S]*?\}/, '').replace(/\*\s+as\s+[A-Za-z_$][\w$]*/, '').replace(/,/g, '').replace(/\btype\b/, '').trim()
    if (/^[A-Za-z_$][\w$]*$/.test(beforeBrace)) {
      out.push({ module: mod, alias: beforeBrace, imported: beforeBrace, line })
    }
  }

  // CommonJS require: const foo = require('./bar') / const { a, b: c } = require('./bar')
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const defReq = line.match(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\s*\(\s*['"]([^'"]+)['"]\s*\)/)
    if (defReq) out.push({ module: defReq[2], alias: defReq[1], imported: '*', line: i + 1 })
    const destReq = line.match(/\b(?:const|let|var)\s*\{([^}]+)\}\s*=\s*require\s*\(\s*['"]([^'"]+)['"]\s*\)/)
    if (destReq) {
      for (const part of destReq[1].split(',')) {
        const trimmed = part.trim()
        if (!trimmed) continue
        const rename = trimmed.match(/^([A-Za-z_$][\w$]*)\s*:\s*([A-Za-z_$][\w$]*)$/)
        if (rename) out.push({ module: destReq[2], alias: rename[2], imported: rename[1], line: i + 1 })
        else if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) out.push({ module: destReq[2], alias: trimmed, imported: trimmed, line: i + 1 })
      }
    }
  }
  return out
}

/** Parse tsconfig.json / jsconfig.json compilerOptions.paths (tolerates comments and trailing commas). */
export function parseTsConfigPaths(text, configDir = '') {
  try {
    const stripped = String(text || '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/,\s*([}\]])/g, '$1')
    const parsed = JSON.parse(stripped)
    const opts = parsed?.compilerOptions || {}
    const baseUrl = opts.baseUrl ? path.posix.join(configDir, String(opts.baseUrl)) : configDir
    const paths = opts.paths && typeof opts.paths === 'object' ? opts.paths : {}
    const rules = []
    for (const [pattern, targets] of Object.entries(paths)) {
      if (!Array.isArray(targets) || !targets.length) continue
      const star = pattern.indexOf('*')
      const prefix = star >= 0 ? pattern.slice(0, star) : pattern
      const suffix = star >= 0 ? pattern.slice(star + 1) : ''
      const mapped = targets.filter((t) => typeof t === 'string').map((t) => path.posix.normalize(path.posix.join(baseUrl || '.', t)))
      if (mapped.length) rules.push({ prefix, suffix, wildcard: star >= 0, targets: mapped })
    }
    return rules
  } catch {
    return []
  }
}

function resolveJsTsTarget(fromFile, specifier, knownFiles, pathRules) {
  const candidates = []
  if (specifier.startsWith('.')) {
    const dir = path.posix.dirname(fromFile)
    const joined = path.posix.normalize(path.posix.join(dir === '.' ? '' : dir, specifier))
    candidates.push(joined)
  } else {
    for (const rule of pathRules) {
      if (rule.wildcard) {
        if (specifier.startsWith(rule.prefix) && specifier.endsWith(rule.suffix)) {
          const mid = specifier.slice(rule.prefix.length, specifier.length - rule.suffix.length)
          for (const target of rule.targets) candidates.push(path.posix.normalize(target.replace('*', mid)))
        }
      } else if (specifier === rule.prefix) {
        candidates.push(...rule.targets)
      }
    }
  }
  for (const base of candidates) {
    const clean = base.replace(/^\.\//, '')
    for (const ext of JS_TS_EXTS) {
      const candidate = ext ? `${clean}${ext}` : clean
      if (knownFiles.has(candidate)) return candidate
    }
    // ESM TS files often write `import './foo.js'` when the real source is `foo.ts` or `foo.tsx`.
    if (/\.m?js$/.test(clean)) {
      const stem = clean.replace(/\.m?js$/, '')
      for (const ext of ['.ts', '.tsx', '.mts']) {
        if (knownFiles.has(`${stem}${ext}`)) return `${stem}${ext}`
      }
    }
  }
  return null
}

/**
 * Upgrade JS/TS unresolved/candidate call edges using parsed ES/CJS imports.
 * Only unique target declarations in the resolved file become `resolved`.
 */
export function bindJsTsImports(db) {
  const files = db.prepare("SELECT file_id FROM files WHERE language IN ('typescript','tsx','javascript','vue') AND status='ok'").all().map((r) => r.file_id)
  if (!files.length) return { resolved: 0, ambiguous: 0 }
  const knownFiles = new Set(files)

  const pathRules = []
  for (const row of db.prepare("SELECT value FROM meta WHERE key LIKE 'ts.paths:%'").all()) {
    try {
      const arr = JSON.parse(row.value)
      if (Array.isArray(arr)) pathRules.push(...arr)
    } catch {}
  }

  const defs = db.prepare("SELECT id,name,file_id FROM nodes WHERE language IN ('typescript','tsx','javascript','vue') AND kind IN ('function','method','class')").all()
  const byFileName = new Map()
  for (const d of defs) {
    const key = `${d.file_id}\u0000${d.name}`
    if (!byFileName.has(key)) byFileName.set(key, [])
    byFileName.get(key).push(d)
  }

  // imports table stores: alias = local name, module = "<specifier>|<imported>"
  const importsByFile = new Map()
  for (const row of db.prepare("SELECT file_id,module,alias FROM imports WHERE language='jsts'").all()) {
    if (!importsByFile.has(row.file_id)) importsByFile.set(row.file_id, new Map())
    const [specifier, imported = row.alias] = String(row.module || '').split('\u0000')
    importsByFile.get(row.file_id).set(row.alias, { specifier, imported })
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
    const targetFile = resolveJsTsTarget(edge.file_id, binding.specifier, knownFiles, pathRules)
    if (!targetFile) continue
    const candidates = byFileName.get(`${targetFile}\u0000${targetSymbol}`) || []
    if (candidates.length === 1) {
      updateEdge.run(candidates[0].id, `js/ts import ${binding.specifier} → ${targetSymbol}`, edge.id)
      clearGap.run(edge.file_id, `${edge.callee} @ line ${edge.line}:%`)
      resolved += 1
    } else if (candidates.length > 1) {
      ambiguous += 1
    }
  }
  return { resolved, ambiguous }
}
