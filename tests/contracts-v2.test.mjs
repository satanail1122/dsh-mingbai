import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, openMapDatabase } from '../lib/deep-map.js'
import { extractConfigFacts, extractHttpRoutes, extractHttpCalls, pathMatches, bindHttpContracts } from '../lib/map-contracts.js'
import { deepContractHints } from '../lib/map-query.js'

test('config key and HTTP contract extractors', () => {
  const facts = extractConfigFacts('typescript', 'const a = process.env.API_URL\nprocess.env.DEBUG = "1"\nconst b = process.env["OTHER"]\n')
  assert.ok(facts.some((f) => f.name === 'API_URL' && f.kind === 'read'))
  assert.ok(facts.some((f) => f.name === 'DEBUG' && f.kind === 'write'))
  assert.ok(facts.some((f) => f.name === 'OTHER' && f.kind === 'read'))

  const routes = extractHttpRoutes('typescript', 'app.get("/books/:id", getBook)\nfetch("/api/books/12")\n')
  assert.deepEqual(routes.map((r) => [r.method, r.path]), [['GET', '/books/:id']])
  const calls = extractHttpCalls('typescript', 'const r = await fetch("/api/books/12")\n')
  assert.equal(calls[0].path, '/api/books/12')
  assert.equal(pathMatches('/api/books/12', '/books/:id'), true)
  assert.equal(pathMatches('/api/books', '/books/:id'), false)
})

test('HTTP routes become nodes with handler edges; matched/unmatched calls produce hints, not facts', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-contracts-v2-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'server/routes.ts': 'app.get("/books/:id", getBook)\nfunction getBook(req) { return req }\napp.post("/books", createBook)\nfunction createBook(req) { return req }\n',
    'web/client.ts': 'export async function load(id) {\n  const r = await fetch("/api/books/12")\n  return r\n}\n',
    'server/config.ts': 'export function port() { return process.env.PORT }\nexport function debug() { return process.env.DEBUG_KEY }\n',
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.ok(result.stats.httpContracts.routes >= 2)
  assert.ok(result.stats.httpContracts.matched >= 1)

  const db = openMapDatabase(dbPath)
  try {
    assert.ok(db.prepare("SELECT id FROM nodes WHERE kind='http_route' AND name='GET /books/:id'").get())
    assert.ok(db.prepare("SELECT 1 AS ok FROM edges WHERE kind='handles_route' AND evidence LIKE 'http-contract:%' LIMIT 1").get())
    assert.ok(db.prepare("SELECT 1 AS ok FROM edges WHERE kind='calls_route' AND evidence LIKE 'http-contract:%' LIMIT 1").get())
    assert.ok(db.prepare("SELECT 1 AS ok FROM gaps WHERE kind='http_route_without_caller'").get())
    assert.ok(db.prepare("SELECT id FROM nodes WHERE kind='config' AND name='PORT'").get())
  } finally { db.close() }

  const hints = deepContractHints(dbPath, { limit: 20, detail: true })
  assert.ok(hints.hints.some((hint) => hint.kind === 'config_read_without_writer' && hint.name === 'PORT'))
  assert.ok(hints.hints.some((hint) => hint.kind === 'http_route_without_caller'))
})
