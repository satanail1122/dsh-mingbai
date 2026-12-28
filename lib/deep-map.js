/**
 * General deep-map foundation: Tree-sitter syntax facts for many languages,
 * stored in local SQLite. This layer only emits syntax facts and call/import
 * candidates; semantic binding/framework adapters build on top.
 */
import fs from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { Parser, Language } from '../vendor/tree-sitter/runtime/tree-sitter.js'
import { buildNavigationIndex } from './navigation-index.js'
import { extractQtMetadata, bindQtBridge } from './qt-bridge.js'
import { buildRegions, buildRoutes } from './map-regions.js'
import { extractQtContextBindings, extractQtMemberTypes, extractQmlContextCalls, bindQtContext } from './qt-context.js'
import { extractConfigFacts, extractHttpRoutes, extractHttpCalls, bindHttpContracts } from './map-contracts.js'
import { isStaticModelDir } from './local-embed.js'
import { replaceFileChunks, clearLocalSearchCache } from './local-search.js'
import { parseJsTsImports, parseTsConfigPaths, bindJsTsImports } from './bind-js-ts.js'
import { parsePythonImports, bindPythonImports } from './bind-python.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BUNDLED_MODEL_DIR = path.join(HERE, '../models/semble-zh-qwen3-soupe1hn2judge-512d-int8')
const RUNTIME = path.join(HERE, '../vendor/tree-sitter/runtime')
const WASM = path.join(HERE, '../vendor/tree-sitter/wasm')
const GRAMMARS = {
  typescript: ['ts'], tsx: ['tsx'], javascript: ['js', 'jsx', 'mjs', 'cjs'], python: ['py'],
  go: ['go'], java: ['java'], rust: ['rs'], c: ['c', 'h'], cpp: ['cpp', 'cc', 'cxx', 'hpp'],
  csharp: ['cs'], dart: ['dart'], vue: ['vue'],
}
const GRAMMAR_FILE = { csharp: 'c_sharp' }
let initPromise = null
const parsers = new Map()

async function parserFor(language) {
  if (!parsers.has(language)) {
    if (!initPromise) initPromise = Parser.init({ wasmBinary: await fs.readFile(path.join(RUNTIME, 'tree-sitter.wasm')) })
    await initPromise
    const lang = await Language.load(path.join(WASM, `tree-sitter-${GRAMMAR_FILE[language] || language}.wasm`))
    const parser = new Parser(); parser.setLanguage(lang); parsers.set(language, parser)
  }
  return parsers.get(language)
}

export function languageForFile(fileId) {
  const ext = path.extname(fileId).slice(1).toLowerCase()
  for (const [language, extensions] of Object.entries(GRAMMARS)) if (extensions.includes(ext)) return language
  return null
}

const DEF_TYPES = /^(function_declaration|function_definition|function_item|method_definition|method_declaration|class_declaration|class_definition|interface_declaration|struct_item|enum_item|type_declaration|protocol_declaration|mixin_declaration)$/
const CALL_TYPES = new Set(['call_expression', 'call', 'method_invocation', 'function_call_expression', 'new_expression'])

/** Function names: most grammars use a `name` field, C/C++ hides it in a declarator chain. */
function definitionName(node) {
  const direct = node.childForFieldName('name')?.text
  if (direct) return direct
  if (node.type !== 'function_definition') return ''
  let declarator = node.childForFieldName('declarator'); let guard = 0
  while (declarator && guard++ < 8) {
    const inner = declarator.childForFieldName('declarator')
    if (!inner) break
    declarator = inner
  }
  const text = declarator?.text || ''
  return text.split('::').pop().replace(/\s*\(.*$/, '').trim()
}

function defKind(type) {
  if (/class/.test(type)) return 'class'
  if (/method/.test(type)) return 'method'
  if (/interface|protocol|mixin/.test(type)) return 'interface'
  if (/struct|enum|type/.test(type)) return 'type'
  return 'function'
}

const FIELD_NODE_TYPES = new Set(['member_expression', 'attribute', 'selector_expression', 'field_access', 'field_expression', 'member_access_expression'])
const FIELD_PROPERTY = { member_expression: 'property', attribute: 'attribute', selector_expression: 'field', field_access: 'field', field_expression: 'field', member_access_expression: 'name' }
const FIELD_LANGUAGES = new Set(['typescript', 'tsx', 'javascript', 'python', 'go', 'java', 'rust', 'c', 'cpp', 'csharp'])
const ASSIGNMENT_TYPES = /assignment|update_expression|short_var_declaration/

/** Syntax-only extraction. Names in calls are unresolved candidates, never a call graph edge. */
export async function extractSyntaxFacts(fileId, language, source) {
  const parser = await parserFor(language); const tree = parser.parse(source)
  const nodes = []; const calls = []; const imports = []; const fields = []
  const visit = (node) => {
    if (DEF_TYPES.test(node.type)) {
      const name = definitionName(node)
      if (name) nodes.push({ id: `${fileId}#def:${name}@${node.startPosition.row + 1}`, kind: defKind(node.type), name, fileId, startLine: node.startPosition.row + 1, endLine: node.endPosition.row + 1, evidence: node.type, confidence: 'syntax' })
    } else if (node.type === 'variable_declarator' && ['typescript', 'tsx', 'javascript', 'vue'].includes(language)) {
      const varName = node.childForFieldName('name')?.text
      const val = node.childForFieldName('value')
      const isFnVal = val && (val.type === 'arrow_function' || val.type === 'function_expression' || val.type === 'function')
      const isWrappedFn = val && val.type === 'call_expression' && /\b(?:memo|forwardRef|useCallback|defineComponent)\b/.test(val.childForFieldName('function')?.text || '')
      if (varName && /^[A-Za-z_$][\w$]*$/.test(varName) && (isFnVal || isWrappedFn)) {
        nodes.push({ id: `${fileId}#def:${varName}@${node.startPosition.row + 1}`, kind: 'function', name: varName, fileId, startLine: node.startPosition.row + 1, endLine: node.endPosition.row + 1, evidence: val.type, confidence: 'syntax' })
      }
    }
    if (CALL_TYPES.has(node.type)) {
      const fn = node.childForFieldName('function') || node.childForFieldName('name')
      const parts = (fn?.text || '').split(/[.>:]/).filter(Boolean)
      const target = parts.at(-1)
      const qualifier = parts.length > 1 ? parts[parts.length - 2] : ''
      if (target && /^[A-Za-z_$][\w$]*$/.test(target)) calls.push({ id: `${fileId}#call:${target}@${node.startPosition.row + 1}:${node.startPosition.column}`, callee: target, qualifier, fileId, startLine: node.startPosition.row + 1, endLine: node.endPosition.row + 1, evidence: node.type, confidence: 'syntax' })
    }
    if (/import_statement|import_from_statement|use_declaration|include_directive|import_directive/.test(node.type)) imports.push({ fileId, startLine: node.startPosition.row + 1, endLine: node.endPosition.row + 1, text: node.text.slice(0, 300) })
    if (FIELD_LANGUAGES.has(language) && FIELD_NODE_TYPES.has(node.type)) {
      const prop = node.childForFieldName(FIELD_PROPERTY[node.type])
      const name = (prop?.text || '').replace(/^['"`]|['"`]$/g, '')
      if (prop && /^[A-Za-z_$][\w$]*$/.test(name)) {
        const parent = node.parent
        const isCallee = Boolean(parent && CALL_TYPES.has(parent.type) && parent.childForFieldName('function')?.startIndex === node.startIndex)
        if (!isCallee) {
          let write = false; let up = node.parent
          for (let depth = 0; up && depth < 4; depth++, up = up.parent) {
            if (!ASSIGNMENT_TYPES.test(up.type)) continue
            const left = up.childForFieldName('left') || up.childForFieldName('lhs')
            if (left && left.startIndex <= node.startIndex && left.endIndex >= node.endIndex) { write = true; break }
          }
          fields.push({ name, line: node.startPosition.row + 1, kind: write ? 'write' : 'read', evidence: node.type })
        }
      }
    }
    for (const child of node.namedChildren) visit(child)
  }
  visit(tree.rootNode); tree.delete()
  // String-key field access (obj["seq"], value("seq")) is not a member-expression
  // node; add a syntax-level (not data-flow) pass for the common forms.
  if (FIELD_LANGUAGES.has(language)) {
    const lines = String(source).split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      for (const match of line.matchAll(/\[\s*(["'])([A-Za-z_$][\w$]*)\1\s*\]/g)) {
        const tail = line.slice((match.index || 0) + match[0].length)
        fields.push({ name: match[2], line: i + 1, kind: /^\s*=[^=]/.test(tail) ? 'write' : 'read', evidence: 'subscript_string' })
      }
      for (const match of line.matchAll(/\b(?:value|getValue|getProperty|getattr|property|attribute|get)\s*\(\s*(?:QStringLiteral\s*\(\s*)?["']([A-Za-z_]\w*)["']/g)) {
        fields.push({ name: match[1], line: i + 1, kind: 'read', evidence: 'string_key_argument' })
      }
    }
  }
  return { fileId, language, nodes, calls, imports, fields }
}

export const EXTRACTOR_VERSION = '12'

export function openMapDatabase(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout=5000;')
  if (file !== ':memory:') {
    try { db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;') } catch {}
  }
  let currentSchema = ''
  try { currentSchema = db.prepare("SELECT value FROM meta WHERE key='schemaVersion'").get()?.value || '' } catch {}
  if (currentSchema === '3') return db
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS files (file_id TEXT PRIMARY KEY, language TEXT NOT NULL, content_hash TEXT NOT NULL, status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS nodes (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, file_id TEXT NOT NULL, start_line INTEGER, end_line INTEGER, language TEXT, evidence TEXT, confidence TEXT NOT NULL, extra_json TEXT DEFAULT '{}');
    CREATE TABLE IF NOT EXISTS edges (id INTEGER PRIMARY KEY AUTOINCREMENT, from_id TEXT NOT NULL, to_id TEXT, kind TEXT NOT NULL, callee TEXT, file_id TEXT, line INTEGER, confidence TEXT NOT NULL, evidence TEXT);
    CREATE TABLE IF NOT EXISTS gaps (id INTEGER PRIMARY KEY AUTOINCREMENT, file_id TEXT, kind TEXT NOT NULL, detail TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS imports (id INTEGER PRIMARY KEY AUTOINCREMENT, file_id TEXT NOT NULL, language TEXT NOT NULL, module TEXT NOT NULL, alias TEXT DEFAULT '', line INTEGER);
    CREATE TABLE IF NOT EXISTS qt_emits (id INTEGER PRIMARY KEY AUTOINCREMENT, file_id TEXT NOT NULL, name TEXT NOT NULL, line INTEGER);
    CREATE TABLE IF NOT EXISTS semantic_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, project_id TEXT, query TEXT, lang TEXT, model TEXT, ms INTEGER DEFAULT 0, hit_count INTEGER DEFAULT 0, top_file TEXT DEFAULT '', snippet_bytes INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS routes (id TEXT PRIMARY KEY, title TEXT NOT NULL, from_node TEXT, to_node TEXT, steps_json TEXT, confidence TEXT DEFAULT 'derived', evidence TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS change_feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, project_id TEXT, files_json TEXT, description TEXT, verdict TEXT, note TEXT);
    CREATE TABLE IF NOT EXISTS qt_context (name TEXT NOT NULL, member TEXT NOT NULL, file_id TEXT, line INTEGER, PRIMARY KEY(name, member));
    CREATE TABLE IF NOT EXISTS qt_members (member TEXT PRIMARY KEY, type TEXT, file_id TEXT, line INTEGER);
    CREATE TABLE IF NOT EXISTS qt_qml_calls (name TEXT, method TEXT, file_id TEXT, line INTEGER);
    CREATE TABLE IF NOT EXISTS http_routes (method TEXT NOT NULL, path TEXT NOT NULL, file_id TEXT NOT NULL, line INTEGER, PRIMARY KEY(method,path,file_id,line));
    CREATE TABLE IF NOT EXISTS http_calls (method TEXT, path TEXT, file_id TEXT, line INTEGER, owner_node TEXT);
    CREATE TABLE IF NOT EXISTS regions (id TEXT PRIMARY KEY, parent_id TEXT, level INTEGER NOT NULL, title TEXT NOT NULL, summary TEXT DEFAULT '', confidence TEXT NOT NULL DEFAULT 'derived', evidence TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS node_regions (node_id TEXT NOT NULL, region_id TEXT NOT NULL, role TEXT DEFAULT 'member', PRIMARY KEY(node_id, region_id));
    CREATE TABLE IF NOT EXISTS build_jobs (id TEXT PRIMARY KEY, project_id TEXT, status TEXT NOT NULL, phase TEXT, done INTEGER DEFAULT 0, total INTEGER DEFAULT 0, error TEXT DEFAULT '', started_at TEXT, finished_at TEXT, stats_json TEXT DEFAULT '{}');
    CREATE TABLE IF NOT EXISTS build_steps (job_id TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL, detail TEXT DEFAULT '', PRIMARY KEY(job_id, name));
    CREATE TABLE IF NOT EXISTS code_chunks (id INTEGER PRIMARY KEY AUTOINCREMENT, file_id TEXT NOT NULL, node_id TEXT DEFAULT '', symbol_name TEXT DEFAULT '', start_line INTEGER NOT NULL, end_line INTEGER NOT NULL, text TEXT NOT NULL, fts_text TEXT NOT NULL, vec_i8 BLOB);
    CREATE VIRTUAL TABLE IF NOT EXISTS code_chunks_fts USING fts5(fts_text, file_id, symbol_name, content='code_chunks', content_rowid='id');
    CREATE INDEX IF NOT EXISTS nodes_file ON nodes(file_id);
    CREATE INDEX IF NOT EXISTS nodes_name ON nodes(name);
    CREATE INDEX IF NOT EXISTS edges_from ON edges(from_id);
    CREATE INDEX IF NOT EXISTS edges_to ON edges(to_id);
    CREATE INDEX IF NOT EXISTS imports_file ON imports(file_id);
    CREATE INDEX IF NOT EXISTS code_chunks_file ON code_chunks(file_id);
  `)
  const edgeColumns = db.prepare('PRAGMA table_info(edges)').all().map((column) => column.name)
  if (!edgeColumns.includes('qualifier')) db.exec("ALTER TABLE edges ADD COLUMN qualifier TEXT DEFAULT ''")
  db.exec("INSERT INTO meta(key,value) VALUES('schemaVersion','3') ON CONFLICT(key) DO UPDATE SET value='3'")
  return db
}

/** Parse Go import declarations (single line and block form) without executing code. */
export function parseGoImports(source) {
  const out = []; let block = false
  for (const [index, raw] of String(source).split('\n').entries()) {
    const line = raw.replace(/\/\/.*$/, '')
    if (/^\s*import\s*\(\s*$/.test(line)) { block = true; continue }
    if (block && /^\s*\)\s*$/.test(line)) { block = false; continue }
    const match = block ? line.match(/^\s*(?:([A-Za-z_.]\w*)\s+)?"([^"]+)"\s*$/) : line.match(/^\s*import\s+(?:([A-Za-z_.]\w*)\s+)?"([^"]+)"/)
    if (!match) continue
    if (match[1] === '_' || match[1] === '.') continue
    out.push({ module: match[2], alias: match[1] || match[2].split('/').pop(), line: index + 1 })
  }
  return out
}

/**
 * Upgrade syntax-only call candidates using lexical visibility:
 *  - unique declaration in the same file -> resolved edge;
 *  - unique declaration in the project -> heuristic edge (still not proven);
 *  - zero or multiple global candidates -> keep unresolved and record a gap.
 * No import/type proof yet, so cross-file candidates are never labelled resolved.
 */
export function bindSyntaxCalls(db) {
  db.exec("DELETE FROM gaps WHERE kind IN ('ambiguous_call','unresolved_symbol')")
  const defs = db.prepare("SELECT id,name,file_id FROM nodes WHERE kind IN ('function','method')").all()
  const byName = new Map(); for (const d of defs) { if (!byName.has(d.name)) byName.set(d.name, []); byName.get(d.name).push(d) }
  const rows = db.prepare("SELECT id,callee,file_id,line FROM edges WHERE kind='unresolved_call'").all()
  const update = db.prepare('UPDATE edges SET to_id=?,kind=?,confidence=? WHERE id=?')
  const gap = db.prepare('INSERT INTO gaps(file_id,kind,detail) VALUES(?,?,?)')
  let resolved = 0; let heuristic = 0; let ambiguous = 0; let missing = 0
  for (const row of rows) {
    const all = byName.get(row.callee) || []; const local = all.filter((d) => d.file_id === row.file_id)
    if (local.length === 1) { update.run(local[0].id, 'calls', 'resolved', row.id); resolved += 1 }
    else if (!local.length && all.length === 1) { update.run(all[0].id, 'candidate_call', 'heuristic', row.id); heuristic += 1 }
    else if (all.length > 1) { gap.run(row.file_id, 'ambiguous_call', `${row.callee} @ line ${row.line}: ${all.length} candidates`); ambiguous += 1 }
    else { gap.run(row.file_id, 'unresolved_symbol', `${row.callee} @ line ${row.line}: no first-party definition`); missing += 1 }
  }
  return { total: rows.length, resolved, heuristic, ambiguous, missing }
}

/**
 * Go binding through package imports. go.mod establishes the module path;
 * import aliases map a qualified call to the target directory. Only a unique
 * same-package definition or an unambiguous import match becomes resolved;
 * everything else stays an explicit candidate/gap.
 */
export function bindGoImports(db) {
  const goFiles = db.prepare("SELECT file_id FROM files WHERE language='go' AND status='ok'").all().map((row) => row.file_id)
  if (!goFiles.length) return { resolved: 0, samePackage: 0, ambiguous: 0 }
  const goSet = new Set(goFiles)
  const dirname = (file) => { const at = file.lastIndexOf('/'); return at < 0 ? '' : file.slice(0, at) }
  const modules = db.prepare("SELECT key,value FROM meta WHERE key LIKE 'go.module:%'").all()
    .map((row) => ({ dir: row.key.slice('go.module:'.length), module: row.value }))
    .sort((a, b) => b.dir.length - a.dir.length)
  const defs = db.prepare("SELECT id,name,file_id FROM nodes WHERE language='go' AND kind IN ('function','method')").all()
  const byDirName = new Map()
  for (const def of defs) {
    const key = `${dirname(def.file_id)}\u0000${def.name}`
    if (!byDirName.has(key)) byDirName.set(key, [])
    byDirName.get(key).push(def)
  }
  const importsByFile = new Map()
  for (const row of db.prepare("SELECT file_id,module,alias FROM imports WHERE language='go'").all()) {
    if (!importsByFile.has(row.file_id)) importsByFile.set(row.file_id, new Map())
    importsByFile.get(row.file_id).set(row.alias, row.module)
  }
  const targetDirFor = (modulePath) => {
    for (const entry of modules) {
      if (modulePath === entry.module) return entry.dir
      if (modulePath.startsWith(entry.module + '/')) {
        const rest = modulePath.slice(entry.module.length + 1)
        return entry.dir ? `${entry.dir}/${rest}` : rest
      }
    }
    return null
  }
  const updateEdge = db.prepare("UPDATE edges SET to_id=?, kind='calls', confidence='resolved', evidence=? WHERE id=?")
  const clearGap = db.prepare("DELETE FROM gaps WHERE file_id=? AND kind IN ('ambiguous_call','unresolved_symbol') AND detail LIKE ?")
  const pending = db.prepare("SELECT id,callee,qualifier,file_id,line FROM edges WHERE kind IN ('unresolved_call','candidate_call')").all()
  let resolved = 0; let samePackage = 0; let ambiguous = 0
  for (const edge of pending) {
    if (!goSet.has(edge.file_id)) continue
    const qualifier = edge.qualifier || ''
    let candidates = []
    if (qualifier) {
      const modulePath = importsByFile.get(edge.file_id)?.get(qualifier)
      if (!modulePath) continue
      const dir = targetDirFor(modulePath)
      if (dir === null) continue
      candidates = byDirName.get(`${dir}\u0000${edge.callee}`) || []
      if (candidates.length === 1) {
        updateEdge.run(candidates[0].id, `go import ${modulePath} → ${edge.callee}`, edge.id)
        clearGap.run(edge.file_id, `${edge.callee} @ line ${edge.line}:%`)
        resolved += 1
      } else if (candidates.length > 1) ambiguous += 1
    } else {
      candidates = byDirName.get(`${dirname(edge.file_id)}\u0000${edge.callee}`) || []
      if (candidates.length === 1) {
        updateEdge.run(candidates[0].id, `go same package → ${edge.callee}`, edge.id)
        clearGap.run(edge.file_id, `${edge.callee} @ line ${edge.line}:%`)
        samePackage += 1
      }
    }
  }
  return { resolved, samePackage, ambiguous }
}

/**
 * Incremental-by-file syntax map build. A file whose content hash is unchanged
 * is skipped; changed files replace only their own syntax facts.
 */
export async function buildSyntaxMap({ snapshot, getLines, dbPath, onProgress, embedModelDir } = {}) {
  const db = openMapDatabase(dbPath)
  const modelDir = embedModelDir === false ? '' : (embedModelDir || (isStaticModelDir(BUNDLED_MODEL_DIR) ? BUNDLED_MODEL_DIR : ''))
  const extractorVersion = db.prepare("SELECT value FROM meta WHERE key='extractorVersion'").get()?.value || ''
  const forceReparse = extractorVersion !== EXTRACTOR_VERSION
  try {
    for (const file of (snapshot.files || []).filter((entry) => /(^|\/)go\.mod$/.test(entry.id))) {
      const rows = await getLines(file.id); const text = rows.map((row) => row.text).join('\n')
      const match = text.match(/^\s*module\s+["']?([^\s"']+)/m)
      if (match) {
        const dir = path.posix.dirname(file.id); const key = `go.module:${dir === '.' ? '' : dir}`
        db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, match[1])
      }
    }
    for (const file of (snapshot.files || []).filter((entry) => /(^|\/)(?:ts|js)config\.json$/.test(entry.id))) {
      const rows = await getLines(file.id); const text = rows.map((row) => row.text).join('\n')
      const dir = path.posix.dirname(file.id)
      const rules = parseTsConfigPaths(text, dir === '.' ? '' : dir)
      if (rules.length) {
        const key = `ts.paths:${dir === '.' ? '' : dir}`
        db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(rules))
      }
    }
  } catch {}
  const supported = (snapshot.files || []).filter((file) => languageForFile(file.id) && !file.kind?.includes('generated'))
  let done = 0; let parsed = 0; let skipped = 0; const gaps = []
  const insertFile = db.prepare('INSERT INTO files(file_id,language,content_hash,status) VALUES(?,?,?,?) ON CONFLICT(file_id) DO UPDATE SET language=excluded.language,content_hash=excluded.content_hash,status=excluded.status')
  const existing = db.prepare('SELECT content_hash FROM files WHERE file_id=? AND status=?')
  const delNodes = db.prepare('DELETE FROM nodes WHERE file_id=?'); const delEdges = db.prepare('DELETE FROM edges WHERE file_id=?'); const delGaps = db.prepare('DELETE FROM gaps WHERE file_id=?'); const delImports = db.prepare('DELETE FROM imports WHERE file_id=?')
  const insNode = db.prepare('INSERT OR REPLACE INTO nodes(id,kind,name,file_id,start_line,end_line,language,evidence,confidence) VALUES(?,?,?,?,?,?,?,?,?)')
  const insEdge = db.prepare('INSERT INTO edges(from_id,to_id,kind,callee,qualifier,file_id,line,confidence,evidence) VALUES(?,?,?,?,?,?,?,?,?)')
  const insGap = db.prepare('INSERT INTO gaps(file_id,kind,detail) VALUES(?,?,?)')
  const insImport = db.prepare('INSERT INTO imports(file_id,language,module,alias,line) VALUES(?,?,?,?,?)')
  const insFieldNode = db.prepare("INSERT OR IGNORE INTO nodes(id,kind,name,file_id,start_line,end_line,language,evidence,confidence) VALUES(?,'field',?,'',1,1,'','field_access','syntax')")
  const delQtEmits = db.prepare('DELETE FROM qt_emits WHERE file_id=?')
  const insQtEmit = db.prepare('INSERT INTO qt_emits(file_id,name,line) VALUES(?,?,?)')
  const delQtContext = db.prepare('DELETE FROM qt_context WHERE file_id=?')
  const insQtContext = db.prepare('INSERT OR REPLACE INTO qt_context(name,member,file_id,line) VALUES(?,?,?,?)')
  const delQtMembers = db.prepare('DELETE FROM qt_members WHERE file_id=?')
  const insQtMember = db.prepare('INSERT OR REPLACE INTO qt_members(member,type,file_id,line) VALUES(?,?,?,?)')
  const insConfigNode = db.prepare("INSERT OR IGNORE INTO nodes(id,kind,name,file_id,start_line,end_line,language,evidence,confidence) VALUES(?,'config',?,'',1,1,'','config_key','syntax')")
  const delHttpRoutes = db.prepare('DELETE FROM http_routes WHERE file_id=?')
  const insHttpRoute = db.prepare('INSERT OR REPLACE INTO http_routes(method,path,file_id,line) VALUES(?,?,?,?)')
  const delHttpCalls = db.prepare('DELETE FROM http_calls WHERE file_id=?')
  const insHttpCall = db.prepare('INSERT INTO http_calls(method,path,file_id,line,owner_node) VALUES(?,?,?,?,?)')
  for (const file of supported) {
    const language = languageForFile(file.id)
    try {
      let rows = null; let source = ''; let hash = file.hash || ''
      if (!forceReparse && hash && existing.get(file.id, 'ok')?.content_hash === hash) { skipped += 1; done += 1; onProgress?.({ done, total: supported.length, phase: 'parsing' }); continue }
      rows = await getLines(file.id); source = rows.map((row) => row.text).join('\n')
      if (!hash) hash = createHash('sha1').update(source).digest('hex')
      if (!forceReparse && existing.get(file.id, 'ok')?.content_hash === hash) { skipped += 1; done += 1; onProgress?.({ done, total: supported.length, phase: 'parsing' }); continue }
      const facts = await extractSyntaxFacts(file.id, language, source)
      delNodes.run(file.id); delEdges.run(file.id); delGaps.run(file.id); delImports.run(file.id)
      insertFile.run(file.id, language, hash, 'ok')
      if (language === 'go') for (const imp of parseGoImports(source)) insImport.run(file.id, 'go', imp.module, imp.alias, imp.line)
      else if (['typescript', 'tsx', 'javascript', 'vue'].includes(language)) for (const imp of parseJsTsImports(source)) insImport.run(file.id, 'jsts', `${imp.module}\u0000${imp.imported}`, imp.alias, imp.line)
      else if (language === 'python') for (const imp of parsePythonImports(source)) insImport.run(file.id, 'python', `${imp.module}\u0000${imp.imported}`, imp.alias, imp.line)
      const funcs = facts.nodes.filter((n) => ['function', 'method'].includes(n.kind))
      const ownerFor = (line) => funcs.filter((f) => f.startLine <= line && f.endLine >= line).sort((a, b) => (a.endLine - a.startLine) - (b.endLine - b.startLine))[0]
      for (const node of facts.nodes) insNode.run(node.id, node.kind, node.name, file.id, node.startLine, node.endLine, language, node.evidence, node.confidence)
      for (const call of facts.calls) {
        const owner = ownerFor(call.startLine)
        // Unresolved syntax candidates only. A binding adapter must set to_id before it becomes a graph edge.
        if (owner) insEdge.run(owner.id, null, 'unresolved_call', call.callee, call.qualifier || '', file.id, call.startLine, 'syntax', call.evidence)
      }
      for (const field of facts.fields || []) {
        const owner = ownerFor(field.line)
        if (!owner) continue
        insFieldNode.run(`field:${field.name}`, field.name)
        insEdge.run(owner.id, `field:${field.name}`, field.kind === 'write' ? 'writes_field' : 'reads_field', field.name, '', file.id, field.line, 'syntax', field.evidence)
      }
      if (FIELD_LANGUAGES.has(language)) {
        const dynamic = (source.match(/\[\s*[A-Za-z_$][\w$]*\s*\]/g) || []).length
        if (dynamic > 0) insGap.run(file.id, 'dynamic_field_access', `${dynamic} 处动态下标访问（obj[key]）未纳入字段索引`)
      }
      if (language === 'c' || language === 'cpp') {
        const qt = extractQtMetadata(file.id, source)
        for (const qtNode of qt.nodes) insNode.run(qtNode.id, qtNode.kind, qtNode.name, file.id, qtNode.startLine, qtNode.endLine, language, qtNode.evidence, qtNode.confidence)
        for (const qtEdge of qt.edges) insEdge.run(qtEdge.from, qtEdge.to, qtEdge.kind, null, '', file.id, qtEdge.line || null, 'resolved', qtEdge.evidence || 'Qt metadata')
        delQtEmits.run(file.id)
        for (const emit of qt.emits) insQtEmit.run(file.id, emit.name, emit.line)
        delQtContext.run(file.id); delQtMembers.run(file.id)
        for (const binding of extractQtContextBindings(source)) insQtContext.run(binding.name, binding.member, file.id, binding.line)
        for (const member of extractQtMemberTypes(source)) insQtMember.run(member.member, member.type, file.id, member.line)
      }
      for (const fact of extractConfigFacts(language, source)) {
        const owner = ownerFor(fact.line)
        insConfigNode.run(`config:${fact.name}`, fact.name)
        insEdge.run(owner ? owner.id : `file:${file.id}`, `config:${fact.name}`, fact.kind === 'write' ? 'writes_config' : 'reads_config', fact.name, '', file.id, fact.line, 'syntax', 'config_key')
      }
      delHttpRoutes.run(file.id); delHttpCalls.run(file.id)
      for (const route of extractHttpRoutes(language, source)) insHttpRoute.run(route.method, route.path, file.id, route.line)
      for (const call of extractHttpCalls(language, source)) {
        const owner = ownerFor(call.line)
        insHttpCall.run(call.method, call.path, file.id, call.line, owner ? owner.id : null)
      }
      replaceFileChunks(db, { fileId: file.id, source, nodes: facts.nodes, modelDir })
      parsed += 1
    } catch (error) {
      insertFile.run(file.id, language, '', 'failed'); insGap.run(file.id, 'parse_failed', String(error?.message || error).slice(0, 300)); gaps.push(file.id)
    }
    done += 1; onProgress?.({ done, total: supported.length, phase: 'parsing' })
  }
  // QML is not covered by the Tree-sitter grammar set. Its validated adapter
  // (functions, signals, property handlers, connects and Router routes) writes
  // into the same SQLite map so Agent queries see one unified graph.
  let qml = { files: 0, nodes: 0, edges: 0 }
  if ((snapshot.files || []).some((file) => file.id.endsWith('.qml'))) {
    onProgress?.({ done, total: supported.length, phase: 'adapting' })
    try {
      db.exec('BEGIN')
      const nav = await buildNavigationIndex({ snapshot, getLines })
      // candidate_call edges from syntax calls to a QML function are created by
      // bindSyntaxCalls after this block. On a no-op rebuild the QML nodes are
      // reinserted with the same deterministic ids, so keep those edges instead
      // of silently losing them (incremental build must equal a full build).
      db.exec("DELETE FROM edges WHERE (from_id LIKE 'qml:%' OR to_id LIKE 'qml:%' OR to_id LIKE 'route:%') AND kind <> 'candidate_call'; DELETE FROM nodes WHERE language='qml'")
      const qmlFiles = new Set((snapshot.files || []).filter((file) => file.id.endsWith('.qml')).map((file) => file.id))
      for (const fileId of qmlFiles) {
        const meta = snapshot.files.find((file) => file.id === fileId)
        insertFile.run(fileId, 'qml', `loc:${meta?.loc || 0}`, 'ok'); qml.files += 1
      }
      const imported = new Set()
      for (const node of nav.nodes.values()) {
        if (node.kind === 'route') {
          insNode.run(node.id, 'route', node.name, '', 1, 1, 'qml', 'Router.makeTarget', 'resolved'); imported.add(node.id); qml.nodes += 1
        } else if (node.fileId && qmlFiles.has(node.fileId) && ['function', 'signal', 'handler'].includes(node.kind)) {
          insNode.run(node.id, node.kind, node.name, node.fileId, node.startLine, node.endLine, 'qml', node.kind, node.kind === 'function' ? 'resolved' : 'syntax'); imported.add(node.id); qml.nodes += 1
        }
      }
      const allowed = new Set(['calls', 'emits', 'connects', 'routes_to'])
      for (const edge of nav.edges) {
        if (!allowed.has(edge.kind) || !imported.has(edge.from) || !imported.has(edge.to)) continue
        insEdge.run(edge.from, edge.to, edge.kind, null, '', edge.fileId || '', edge.line || null, edge.confidence === 'static' ? 'resolved' : 'resolved_by_adapter', edge.reason || edge.kind); qml.edges += 1
      }
      // QML context-property calls (`authManager.login(...)`) for the C++ Q_INVOKABLE bridge.
      db.exec('DELETE FROM qt_qml_calls')
      const contextNames = new Set(db.prepare('SELECT DISTINCT name FROM qt_context').all().map((row) => row.name))
      const qmlOwnersByFile = new Map()
      for (const node of nav.nodes.values()) {
        if ((node.kind === 'function' || node.kind === 'handler') && node.fileId) {
          if (!qmlOwnersByFile.has(node.fileId)) qmlOwnersByFile.set(node.fileId, [])
          qmlOwnersByFile.get(node.fileId).push(node)
        }
      }
      const qmlLines = new Map()
      for (const fileId of qmlFiles) qmlLines.set(fileId, await getLines(fileId))
      if (contextNames.size) {
        const insertCall = db.prepare('INSERT INTO qt_qml_calls(name,method,file_id,line) VALUES(?,?,?,?)')
        for (const [fileId, rows] of qmlLines) for (const call of extractQmlContextCalls(rows, contextNames)) insertCall.run(call.name, call.method, fileId, call.line)
      }
      // QML property declarations + references → syntax-level field edges.
      for (const [fileId, rows] of qmlLines) {
        const declarations = new Map()
        for (const row of rows) {
          const match = String(row.text).match(/^\s*(?:readonly\s+)?(?:required\s+)?property\s+[\w.<>]+(?:\s*<[^>]*>)?\s+([A-Za-z_]\w*)/)
          if (match) declarations.set(match[1], row.number)
        }
        if (!declarations.size) continue
        const owners = qmlOwnersByFile.get(fileId) || []
        // one tokenization pass instead of property×line regex tests (kept a no-op update < 1s).
        const refs = new Map()
        for (const row of rows) {
          const words = new Set(String(row.text).match(/[A-Za-z_]\w*/g) || [])
          for (const word of words) {
            if (!declarations.has(word) || declarations.get(word) === row.number) continue
            if (!refs.has(word)) refs.set(word, [])
            refs.get(word).push(row.number)
          }
        }
        for (const [name, lineNumbers] of refs) {
          insFieldNode.run(`field:${name}`, name)
          for (const lineNumber of lineNumbers) {
            const owner = owners.filter((node) => node.startLine <= lineNumber && node.endLine >= lineNumber).sort((a, b) => (a.endLine - a.startLine) - (b.endLine - b.startLine))[0]
            if (owner) insEdge.run(owner.id, `field:${name}`, 'reads_field', name, '', fileId, lineNumber, 'syntax', 'qml_property_ref')
          }
        }
      }
      for (const [fileId, rows] of qmlLines) {
        const qmlSource = rows.map((row) => row.text).join('\n')
        replaceFileChunks(db, { fileId, source: qmlSource, nodes: qmlOwnersByFile.get(fileId) || [], modelDir })
      }
      db.exec('COMMIT')
    } catch (error) {
      try { db.exec('ROLLBACK') } catch {}
      db.prepare("INSERT INTO gaps(file_id,kind,detail) VALUES(?,?,?)").run('', 'qml_adapter_failed', String(error?.message || error).slice(0, 300))
    }
  }
  db.exec("DELETE FROM nodes WHERE kind='field' AND id NOT IN (SELECT to_id FROM edges WHERE kind IN ('reads_field','writes_field') AND to_id IS NOT NULL)")
  db.exec("DELETE FROM nodes WHERE kind='config' AND id NOT IN (SELECT to_id FROM edges WHERE kind IN ('reads_config','writes_config') AND to_id IS NOT NULL)")
  db.prepare("INSERT INTO meta(key,value) VALUES('updatedAt',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(new Date().toISOString())
  onProgress?.({ done, total: supported.length, phase: 'binding' })
  // One transaction for the binding phase: per-statement autocommit fsyncs made
  // a no-op rebuild with ~27k gap rows take tens of seconds.
  let bindings, goBindings, jsTsBindings, pyBindings, qtBridge, qtContext, httpContracts, regionStats, routeStats
  db.exec('BEGIN')
  try {
    bindings = bindSyntaxCalls(db)
    goBindings = bindGoImports(db)
    jsTsBindings = bindJsTsImports(db)
    pyBindings = bindPythonImports(db)
    qtBridge = bindQtBridge(db)
    qtContext = bindQtContext(db)
    httpContracts = bindHttpContracts(db)
    regionStats = buildRegions(db)
    routeStats = buildRoutes(db)
    db.exec('COMMIT')
  } catch (error) { try { db.exec('ROLLBACK') } catch {}; db.close(); throw error }
  const stats = { supported: supported.length, parsed, skipped, failed: gaps.length, nodes: db.prepare('SELECT COUNT(*) AS n FROM nodes').get().n, edges: db.prepare('SELECT COUNT(*) AS n FROM edges').get().n, chunks: db.prepare('SELECT COUNT(*) AS n FROM code_chunks').get().n, unresolvedCalls: db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='unresolved_call'").get().n, bindings, goBindings, jsTsBindings, pyBindings, qtBridge, qtContext, httpContracts, regions: regionStats, routes: routeStats, qml }
  db.prepare("INSERT INTO meta(key,value) VALUES('extractorVersion',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(EXTRACTOR_VERSION)
  db.close()
  clearLocalSearchCache(dbPath)
  return { stats, gaps }
}

/**
 * Backend entry point for a future manual-build job. Reads only files present
 * in the RepoWiki snapshot; prefers direct bounded reads from the validated
 * project root and falls back to the repo source API for virtual providers.
 */
const DEEP_EXCLUDED_DIRS = new Set(['.codewiki', '.project-compass', 'node_modules', '.git', '.dsh-workspace-wiki', '.worktrees', '.better-harness', '.p0-backups', '.stress', '.stress-toolchain', '.superpowers', '.trae', '.qoder', '.vscode', '.workbuddy', 'dist', 'build', 'coverage', '.venv', 'venv', '__pycache__', '.gocache', '.gradle', '.pytest_cache', '.mypy_cache', '.tox', 'vendor', 'third_party', 'target'])
const DEEP_EXCLUDED_FILE = /\.(?:png|jpe?g|webp|gif|bmp|ico|wav|mp3|mp4|mov|pdf|zip|gz|tgz|7z|rar|log|jsonl|tsv)$/i

/** Fast file enumeration for manual map updates (same excludes as the RepoWiki scanner). */
export async function discoverDeepFiles(root) {
  const base = path.resolve(root); const out = []
  const walk = async (dir, rel) => {
    let entries; try { entries = await fs.readdir(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (DEEP_EXCLUDED_DIRS.has(entry.name) || nextRel === 'docs/project-compass') continue
        await walk(path.join(dir, entry.name), nextRel)
      } else if (entry.isFile()) {
        if (DEEP_EXCLUDED_FILE.test(entry.name) || nextRel.includes('docs/project-compass/')) continue
        // go.mod and tsconfig/jsconfig.json are not source, but the map needs them to bind imports.
        if (/(^|\/)(?:go\.mod|(?:ts|js)config\.json)$/.test(nextRel)) { out.push({ id: nextRel, kind: 'config', loc: 0 }); continue }
        if (!(languageForFile(nextRel) || nextRel.endsWith('.qml'))) continue
        try { if ((await fs.stat(path.join(dir, entry.name))).size > 262144) continue } catch { continue } // matches project-compass maxFileBytes
        out.push({ id: nextRel, kind: 'source', loc: 0 })
      }
    }
  }
  await walk(base, '')
  out.sort((a, b) => a.id.localeCompare(b.id))
  return out
}

function pruneDeepFiles(dbPath, removed) {
  if (!removed.length) return
  let db
  try {
    db = openMapDatabase(dbPath)
    for (const fileId of removed) {
      db.prepare('DELETE FROM edges WHERE file_id=?').run(fileId)
      db.prepare('DELETE FROM gaps WHERE file_id=?').run(fileId)
      db.prepare('DELETE FROM node_regions WHERE node_id IN (SELECT id FROM nodes WHERE file_id=?)').run(fileId)
      db.prepare('DELETE FROM nodes WHERE file_id=?').run(fileId)
      db.prepare('DELETE FROM files WHERE file_id=?').run(fileId)
      for (const table of ['imports', 'qt_emits', 'qt_context', 'qt_members', 'http_routes', 'http_calls']) {
        try { db.prepare(`DELETE FROM ${table} WHERE file_id=?`).run(fileId) } catch {}
      }
      try { replaceFileChunks(db, { fileId, source: '', nodes: [], modelDir: '' }) } catch {}
    }
  } finally { try { db?.close() } catch {}; clearLocalSearchCache(dbPath) }
}

export async function buildProjectDeepMap({ repo, projectId, root, dbPath, onProgress }) {
  if (!repo?.analyze || !projectId || !root || !dbPath) throw new Error('缺少 repo / projectId / root / dbPath')
  const base = path.resolve(root)
  let snapshot = null; let fastPath = false; let removed = []
  try {
    const state = repo.getProject?.(projectId)
    if (state?.snapshot) {
      const discovered = await discoverDeepFiles(base)
      const now = new Set(discovered.map((file) => file.id))
      // Only files previously stored in the deep map can be "removed". The RepoWiki
      // snapshot also lists thousands of docs/assets that never entered the map.
      let mapped = []
      try { const db = new DatabaseSync(dbPath, { readOnly: true }); mapped = db.prepare('SELECT file_id FROM files').all().map((row) => row.file_id); db.close() } catch {}
      removed = mapped.filter((id) => !now.has(id))
      snapshot = { ...state.snapshot, files: discovered }
      fastPath = true
    }
  } catch {}
  if (!snapshot) snapshot = await repo.analyze(projectId)
  const getLines = async (fileId) => {
    const target = path.resolve(base, fileId)
    if (target !== base && !target.startsWith(base + path.sep)) throw new Error('source outside project root')
    try {
      const text = await fs.readFile(target, 'utf8')
      return text.replace(/\r\n/g, '\n').split('\n').map((line, i) => ({ number: i + 1, text: line }))
    } catch (error) {
      if (!repo.getSource) throw error
      const rows = []
      for (let offset = 0; ;) {
        const page = await repo.getSource(projectId, fileId, { offset, limit: 500 })
        if (!page?.lines?.length) break
        rows.push(...page.lines)
        const next = page.lines.at(-1).number
        if (next <= offset || !page.hasMoreAfter) break
        offset = next
      }
      return rows
    }
  }
  if (removed.length) pruneDeepFiles(dbPath, removed)
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath, onProgress })
  result.stats.fastPath = fastPath
  result.stats.removedFiles = removed.length
  return result
}
