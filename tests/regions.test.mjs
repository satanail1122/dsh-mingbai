import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, openMapDatabase } from '../lib/deep-map.js'
import { buildRegions, buildRoutes, deepRegionTree, deepAddress, deepRegionSearch, deepRoutes } from '../lib/map-regions.js'

test('deterministic address tree and named routes come from file paths + graph facts', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-regions-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'src/core/entry.ts': 'export function onStart() { return helper() }\nfunction helper() { return 1 }\n',
    'src/util/other.ts': 'export function otherThing() { return 2 }\n',
    'README.md': '# hi\n',
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.ok(result.stats.regions.regions > 0)
  assert.ok(result.stats.routes.routes >= 1)

  const root = deepRegionTree(dbPath)
  assert.equal(root.region.id, 'region:project')
  assert.ok(root.children.some((child) => child.title.includes('src')))

  const db = openMapDatabase(dbPath)
  let helper
  try { helper = db.prepare("SELECT id FROM nodes WHERE name='helper'").get().id } finally { db.close() }
  const address = deepAddress(dbPath, { nodeId: helper })
  assert.ok(address.address.length >= 3)
  assert.equal(address.address.at(-1), 'entry.ts')
  assert.ok(address.address.some((title) => title.includes('src')))
  assert.ok(address.address.some((title) => title.includes('core')))
  assert.ok(Array.isArray(address.routes))

  assert.ok(deepRegionSearch(dbPath, 'core').length >= 1)
  const routes = deepRoutes(dbPath, { query: 'start' })
  assert.ok(routes.length >= 1)
  assert.match(routes[0].title, /helper/)
  assert.ok(routes[0].steps.length >= 2)
})

test('rebuilding regions/routes is idempotent', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-regions-idem-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = { 'a/x.ts': 'export function onGo() { return work() }\nfunction work() {}\n' }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })
  const db = openMapDatabase(dbPath)
  try {
    const before = { regions: db.prepare('SELECT COUNT(*) AS n FROM regions').get().n, routes: db.prepare('SELECT COUNT(*) AS n FROM routes').get().n }
    buildRegions(db); buildRoutes(db)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM regions').get().n, before.regions)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM routes').get().n, before.routes)
  } finally { db.close() }
})
