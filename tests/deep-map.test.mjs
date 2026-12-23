import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { extractSyntaxFacts, buildSyntaxMap, buildProjectDeepMap, languageForFile, openMapDatabase } from '../lib/deep-map.js'

test('Tree-sitter extractor covers multiple language families without per-project rules', async () => {
  const samples = {
    typescript: ['src/a.ts', 'export function greet(name: string) { return helper(name) }'],
    go: ['svc/a.go', 'package svc\nfunc Start() { connect() }'],
    python: ['app/a.py', 'def save_note(x):\n    return persist(x)\n'],
    rust: ['src/a.rs', 'fn handle() { notify(); }'],
    java: ['src/A.java', 'class A { void run() { dispatch(); } }'],
  }
  for (const [language, [file, source]] of Object.entries(samples)) {
    assert.equal(languageForFile(file), language)
    const facts = await extractSyntaxFacts(file, language, source)
    assert.ok(facts.nodes.length >= 1, `${language} should expose definitions`)
    assert.ok(facts.calls.length >= 1, `${language} should expose call candidates`)
    assert.ok(facts.calls.every((c) => c.confidence === 'syntax'))
  }
})

test('SQLite deep map persists facts, reports failures, and skips unchanged files on rebuild', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-deep-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const lines = { 'src/a.ts': 'function helper(x: string) { return x }\nexport function greet(name: string) { return helper(name) }\n', 'svc/a.go': 'package svc\nfunc Start() { connect() }\n', 'bad.py': 'def broken(:\n' }
  const snapshot = { files: Object.keys(lines).map((id) => ({ id, hash: `h:${id}`, kind: 'source' })) }
  const getLines = async (id) => lines[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const first = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(first.stats.supported, 3)
  assert.equal(first.stats.parsed, 3)
  assert.equal(first.stats.skipped, 0)
  assert.ok(first.stats.nodes >= 2)
  assert.equal(first.stats.bindings.resolved, 1, 'same-file unique declaration resolves')
  assert.equal(first.stats.unresolvedCalls, 1, 'missing connect() stays unresolved')
  const second = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(second.stats.parsed, 0)
  assert.equal(second.stats.skipped, 3)
  assert.ok(second.stats.nodes >= 2, 'unchanged facts remain persisted')
  const db = openMapDatabase(dbPath)
  assert.equal(db.prepare("SELECT value FROM meta WHERE key='schemaVersion'").get().value, '2')
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='calls' AND confidence='resolved'").get().n, 1)
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM edges WHERE to_id IS NULL').get().n >= 1, 'unresolved call candidates must not masquerade as resolved edges')
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM gaps WHERE kind='unresolved_symbol'").get().n >= 1)
  db.close()
})

test('QML adapter writes signals, handlers and routes into the same SQLite map', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-deep-qml-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const qml = 'Item {\n signal activated()\n function navigate() { return Router.makeTarget("message", 1) }\n MouseArea {\n  onClicked: root.activated()\n }\n}\n'
  const snapshot = { files: [{ id: 'Popup.qml', kind: 'source', loc: 5, hash: 'q1' }] }
  const getLines = async () => qml.trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.deepEqual(result.stats.qml, { files: 1, nodes: 4, edges: 2 })
  const db = openMapDatabase(dbPath)
  assert.equal(db.prepare("SELECT kind FROM nodes WHERE id='route:message'").get().kind, 'route')
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='connects' OR kind='routes_to'").get().n >= 1)
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM nodes WHERE language='qml' AND kind='signal'").get().n >= 1)
  db.close()
})

test('incremental map detects same-length content changes using SHA-1', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-deep-hash-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const state = { src: 'function first() { return 1 }\nfunction keep() { return 2 }\n' }
  const snapshot = { files: [{ id: 'a.js', kind: 'source' }, { id: 'b.js', kind: 'source' }] }
  const files = { 'a.js': state, 'b.js': { src: 'function other() { return 3 }\n' } }
  const getLines = async (id) => files[id].src.trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const first = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(first.stats.parsed, 2)
  const oldLength = state.src.length
  state.src = state.src.replace('first', 'other')
  assert.equal(state.src.length, oldLength, 'fixture must keep the same byte length')
  const second = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(second.stats.parsed, 1, 'changed file must be reparsed even with identical length')
  assert.equal(second.stats.skipped, 1, 'unchanged file remains cached')
  const db = openMapDatabase(dbPath)
  assert.ok(db.prepare("SELECT id FROM nodes WHERE name='other' AND file_id='a.js'").get())
  assert.equal(db.prepare("SELECT id FROM nodes WHERE name='first' AND file_id='a.js'").get(), undefined)
  db.close()
})

test('project map entry point reads validated root files directly and persists QML + syntax', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-deep-project-')); t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(path.join(dir, 'src'), { recursive: true })
  await writeFile(path.join(dir, 'src/a.ts'), 'function helper() { return 1 }\nexport function run() { return helper() }\n')
  await writeFile(path.join(dir, 'Popup.qml'), 'Item {\n signal activated()\n}\n')
  const snapshot = { files: [{ id: 'src/a.ts', kind: 'source' }, { id: 'Popup.qml', kind: 'source', loc: 3 }] }
  const repo = { analyze: async (id) => { assert.equal(id, 'demo'); return snapshot }, getSource: async () => { throw new Error('direct read should be used') } }
  const dbPath = path.join(dir, 'maps/demo.sqlite')
  const result = await buildProjectDeepMap({ repo, projectId: 'demo', root: dir, dbPath })
  assert.equal(result.stats.parsed, 1)
  assert.equal(result.stats.qml.files, 1)
  assert.equal(result.stats.bindings.resolved, 1)
  const db = openMapDatabase(dbPath)
  assert.ok(db.prepare("SELECT id FROM nodes WHERE name='run' AND language='typescript'").get())
  assert.ok(db.prepare("SELECT id FROM nodes WHERE name='activated' AND language='qml'").get())
  db.close()
})

test('project map fallback pagination keeps every line (0-based offset, no off-by-one)', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-deep-fallback-')); t.after(() => rm(dir, { recursive: true, force: true }))
  // big.ts is NOT written to disk, so direct read fails and repo.getSource paginates.
  const lines = []
  for (let i = 1; i <= 600; i += 1) {
    if (i === 1) lines.push('export function firstFn() { return 0 }')
    else if (i === 501) lines.push('export function lateFn() { return 1 }')
    else lines.push(`// line ${i}`)
  }
  const all = lines.join('\n').split('\n').map((text, i) => ({ number: i + 1, text }))
  const snapshot = { files: [{ id: 'big.ts', kind: 'source', loc: 600 }] }
  const repo = {
    analyze: async () => snapshot,
    getSource: async (projectId, fileId, { offset, limit }) => ({ lines: all.slice(offset, offset + limit), hasMoreAfter: offset + limit < all.length }),
  }
  const dbPath = path.join(dir, 'maps/demo.sqlite')
  await buildProjectDeepMap({ repo, projectId: 'demo', root: dir, dbPath })
  const db = openMapDatabase(dbPath)
  assert.equal(db.prepare("SELECT start_line FROM nodes WHERE name='firstFn'").get().start_line, 1)
  assert.equal(db.prepare("SELECT start_line FROM nodes WHERE name='lateFn'").get().start_line, 501)
  db.close()
})

test('a no-op rebuild keeps candidate_call edges that point at QML functions', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-deep-qml-candidate-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const files = { 'src/a.ts': 'export function run() { foo() }\n', 'View.qml': 'Item {\n function foo() {}\n}\n' }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })
  const db = openMapDatabase(dbPath)
  const before = db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='candidate_call' AND to_id LIKE 'qml:%'").get().n
  db.close()
  assert.equal(before, 1)
  await buildSyntaxMap({ snapshot, getLines, dbPath })
  const db2 = openMapDatabase(dbPath)
  try {
    assert.equal(db2.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='candidate_call' AND to_id LIKE 'qml:%'").get().n, 1)
  } finally { db2.close() }
})
