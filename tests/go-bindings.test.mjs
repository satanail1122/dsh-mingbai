import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, openMapDatabase, parseGoImports } from '../lib/deep-map.js'

const FILES = {
  'go.mod': 'module example.com/demo\n\ngo 1.22\n',
  'server/main.go': [
    'package main',
    '',
    'import (',
    '  "example.com/demo/store"',
    '  h "example.com/demo/util"',
    ')',
    '',
    'func Run() {',
    '  store.Save()',
    '  h.Format()',
    '  helper()',
    '  store.Missing()',
    '}',
    '',
    'func helper() {}',
    '',
  ].join('\n'),
  'server/other.go': 'package main\n\nfunc Other() { helper() }\n',
  'store/store.go': 'package store\n\nfunc Save() {}\n',
  'util/util.go': 'package util\n\nfunc Format() {}\n',
}

function fixture() {
  const ids = Object.keys(FILES)
  return {
    snapshot: { files: ids.map((id) => ({ id, kind: id.endsWith('.mod') ? 'config' : 'source' })) },
    getLines: async (id) => FILES[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text })),
  }
}

test('parseGoImports reads single-line, block and aliased imports without executing code', () => {
  const parsed = parseGoImports('package x\n\nimport "fmt"\nimport alias "example.com/a/b"\nimport (\n  "example.com/c"\n  _ "example.com/blank"\n  . "example.com/dot"\n  wild "example.com/w"\n)\n')
  assert.deepEqual(parsed.map((item) => [item.alias, item.module, item.line]), [
    ['fmt', 'fmt', 3],
    ['alias', 'example.com/a/b', 4],
    ['c', 'example.com/c', 6],
    ['wild', 'example.com/w', 9],
  ])
})

test('Go imports resolve qualified calls and same-package cross-file calls', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-go-bind-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const { snapshot, getLines } = fixture()
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(result.stats.parsed, 4)
  assert.ok(result.stats.goBindings.resolved >= 2, 'import-qualified calls must resolve')
  assert.ok(result.stats.goBindings.samePackage >= 1, 'same-package cross-file call must resolve')

  const db = openMapDatabase(dbPath)
  try {
    const imported = db.prepare("SELECT to_id,evidence FROM edges WHERE kind='calls' AND confidence='resolved' AND evidence LIKE 'go import%'").all()
    assert.equal(imported.length, 2)
    assert.ok(imported.some((row) => row.to_id.endsWith('#def:Save@3') && /store/.test(row.evidence)))
    assert.ok(imported.some((row) => row.to_id.endsWith('#def:Format@3') && /util/.test(row.evidence)))
    const same = db.prepare("SELECT COUNT(*) AS n FROM edges WHERE evidence LIKE 'go same package%' AND confidence='resolved'").get().n
    assert.equal(same, 1)
    assert.ok(db.prepare("SELECT id FROM edges WHERE callee='Missing' AND kind='unresolved_call' AND to_id IS NULL").get(), 'unknown imported symbol stays unresolved')
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM imports WHERE file_id='server/main.go'").get().n, 2)
    assert.ok(db.prepare("SELECT value FROM meta WHERE key='go.module:'").get()?.value === 'example.com/demo')
    assert.ok(db.prepare("SELECT 1 AS ok FROM gaps WHERE file_id='server/main.go' AND kind='unresolved_symbol' AND detail LIKE 'Missing @ line%'").get())
  } finally { db.close() }
})

test('an extractor version change forces a reparse, and an unchanged rebuild skips files again', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-go-version-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const { snapshot, getLines } = fixture()
  const dbPath = path.join(dir, 'map.sqlite')
  const first = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(first.stats.skipped, 0)
  const second = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(second.stats.skipped, first.stats.parsed)
  const db = openMapDatabase(dbPath)
  db.prepare("UPDATE meta SET value='2' WHERE key='extractorVersion'").run()
  db.close()
  const forced = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(forced.stats.skipped, 0, 'old extractor output must be refreshed')
  assert.equal(forced.stats.parsed, 4)
  const stable = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(stable.stats.skipped, 4)
})
