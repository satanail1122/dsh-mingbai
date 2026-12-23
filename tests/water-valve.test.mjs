import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, extractSyntaxFacts, openMapDatabase } from '../lib/deep-map.js'
import { deepResources, deepFieldImpact, deepNeighbors, deepImpact } from '../lib/map-query.js'

const TS = [
  'export function bump(state: any) {',
  '  state.count = state.count + 1',
  '  return state.count',
  '}',
  'export function show(state: any) {',
  '  state.reset()',
  '  return state.count',
  '}',
  '',
].join('\n')
const PY = 'def report(row):\n    return row.count\n'
const FILES = { 'src/a.ts': TS, 'src/b.py': PY }

test('syntax field extraction classifies member reads/writes and skips method calls', async () => {
  const facts = await extractSyntaxFacts('src/a.ts', 'typescript', TS)
  const countWrites = facts.fields.filter((field) => field.name === 'count' && field.kind === 'write')
  const countReads = facts.fields.filter((field) => field.name === 'count' && field.kind === 'read')
  assert.equal(countWrites.length, 1, 'assignment left side is a write')
  assert.ok(countReads.length >= 2, 'right side and return are reads')
  assert.ok(!facts.fields.some((field) => field.name === 'reset'), 'method call is not a field reference')

  const py = await extractSyntaxFacts('src/b.py', 'python', PY)
  assert.ok(py.fields.some((field) => field.name === 'count' && field.kind === 'read'))
})

test('shared field index exposes water valves and per-field readers/writers without polluting neighbors', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-valve-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const snapshot = { files: Object.keys(FILES).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => FILES[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })

  const db = openMapDatabase(dbPath)
  try {
    assert.ok(db.prepare("SELECT id FROM nodes WHERE id='field:count' AND kind='field'").get())
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='writes_field' AND to_id='field:count'").get().n >= 1)
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='reads_field' AND to_id='field:count'").get().n >= 2)
  } finally { db.close() }

  const resources = deepResources(dbPath, { query: 'cou' })
  assert.equal(resources.source, 'deep-map-sqlite')
  const count = resources.resources.find((item) => item.name === 'count')
  assert.ok(count)
  assert.equal(count.users, 3, 'bump, show and report all touch count')
  assert.equal(count.files, 2)
  assert.ok(count.writes >= 1)
  assert.ok(count.reads >= 2)

  const detail = deepFieldImpact(dbPath, { field: 'count' })
  assert.equal(detail.field, 'count')
  assert.equal(detail.users.filter((user) => user.name === 'bump').length >= 2, true)
  assert.ok(detail.users.some((user) => user.direction === 'writes' && user.name === 'bump'))
  assert.ok(detail.users.some((user) => user.direction === 'reads' && user.name === 'report' && user.file === 'src/b.py'))

  const near = deepNeighbors(dbPath, { file: 'src/a.ts', symbol: 'bump' })
  assert.ok(near.neighbors.every((item) => item.kind !== 'field'), 'field edges must not crowd out call neighbors')

  const impact = deepImpact(dbPath, { files: ['src/a.ts'] })
  assert.ok(Array.isArray(impact.resources))
  assert.ok(impact.resources.some((item) => item.name === 'count'))
})

test('C/C++ function definitions take names from their declarator chain (previously zero nodes)', async () => {
  const src = [
    'struct S { int seq; };',
    'int A::run(int x) { return x; }',
    'static int helper() { return A::run(1); }',
    'int f(S *s) { s->seq = 1; return s->seq; }',
    '',
  ].join('\n')
  const facts = await extractSyntaxFacts('src/x.cpp', 'cpp', src)
  assert.ok(facts.nodes.some((node) => node.name === 'run'), 'qualified C++ method name must be extracted')
  assert.ok(facts.nodes.some((node) => node.name === 'helper'))
  assert.ok(facts.nodes.some((node) => node.name === 'f'))
  assert.ok(facts.fields.some((field) => field.name === 'seq' && field.kind === 'write'))
  assert.ok(facts.fields.some((field) => field.name === 'seq' && field.kind === 'read'))
})
