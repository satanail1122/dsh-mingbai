import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, openMapDatabase, discoverDeepFiles } from '../lib/deep-map.js'
import { extractConfigFacts, extractHttpRoutes, extractHttpCalls, pathMatches } from '../lib/map-contracts.js'
import { deepRegionTree, deepAddress } from '../lib/map-regions.js'
import { deepVerifyChange, deepContractHints, deepImpact } from '../lib/map-query.js'
import { parseIntent } from '../lib/intent.js'
import { isChineseQuery, queryTokens } from '../lib/semantic-rank.js'

async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-final-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'src/calc.ts': 'export function add(a: number, b: number) {\n  return a + b\n}\nexport function run(a: number) {\n  return add(a, 1)\n}\nexport function readPort() {\n  return process.env.PORT_NUMBER\n}\n',
    'tests/calc.test.ts': 'import { add } from "../src/calc"\ntest("add", () => { add(1, 2) })\n',
    'web/api.ts': 'export async function listBooks() {\n  await fetch("/api/books/12")\n}\n',
    'server/app.ts': 'app.get("/books/:id", getBook)\nfunction getBook(id: string) { return id }\n',
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  return { dir, dbPath, result, files }
}

test('final-verify: pathMatches covers params, /api prefix and rejects all-wildcard routes', () => {
  assert.equal(pathMatches('/api/books/12', '/books/:id'), true)
  assert.equal(pathMatches('/books/abc/toggle', '/books/{id}/toggle'), true)
  assert.equal(pathMatches('/api/books', '/books/:id'), false)
  assert.equal(pathMatches('/api/channels', '/:name'), false)
})

test('final-verify: extractors handle Go/Python config and HTTP declarations', () => {
  assert.ok(extractConfigFacts('go', 'x := os.Getenv("MY_GO_KEY")\n').some((f) => f.name === 'MY_GO_KEY' && f.kind === 'read'))
  assert.ok(extractConfigFacts('python', 'os.environ["MY_PY_KEY"] = "1"\n').some((f) => f.name === 'MY_PY_KEY' && f.kind === 'write'))
  const routes = extractHttpRoutes('typescript', '@app.get("/api/books")\n')
  assert.equal(routes[0].method, 'GET')
  const calls = extractHttpCalls('python', 'requests.post("/api/books")\n')
  assert.equal(calls[0].method, 'POST')
})

test('final-verify: region tree, address and contract hints work on a fresh map', async (t) => {
  const { dbPath } = await fixture(t)
  const root = deepRegionTree(dbPath)
  assert.equal(root.region.id, 'region:project')
  assert.ok(root.children.length >= 1)
  assert.ok(root.region.subtreeNodes > 0)
  const address = deepAddress(dbPath, { file: 'src/calc.ts', symbol: 'add' })
  assert.ok(address.address.includes('calc.ts'))
  const hints = deepContractHints(dbPath, { limit: 20, detail: true })
  assert.ok(Array.isArray(hints.hints))
})

test('contract hints default payload is bounded (counts+sample); detail returns full hints', async (t) => {
  const { dbPath } = await fixture(t)
  const def = deepContractHints(dbPath, { limit: 20 })
  assert.ok(def.counts && typeof def.total === 'number')
  assert.ok(Array.isArray(def.sample))
  assert.equal(def.hints, undefined)
  const full = deepContractHints(dbPath, { limit: 20, detail: true })
  assert.ok(Array.isArray(full.hints))
  assert.ok(JSON.stringify(def).length < JSON.stringify(full).length)
})

test('impact reports a compact seed summary instead of echoing every node', async (t) => {
  const { dbPath } = await fixture(t)
  const result = deepImpact(dbPath, { files: ['src/calc.ts'], limit: 36 })
  assert.equal(typeof result.seedCount, 'number')
  assert.ok(result.seedCount >= 1)
  assert.ok(result.seeds.length <= 8)
  assert.ok(result.seeds.every((s) => s.name && s.kind && s.line))
})

test('final-verify: verify change reports present files, risk and checks on a fixture map', async (t) => {
  const { dbPath } = await fixture(t)
  const result = deepVerifyChange(dbPath, { files: ['src/calc.ts'], description: '改 add' })
  assert.equal(result.present.length, 1)
  assert.ok(['low', 'medium', 'high'].includes(result.risk))
  assert.ok(result.checks.length > 0)
  assert.ok(result.summary.includes('风险'))
})

test('final-verify: discoverDeepFiles skips node_modules and files over 256KB', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-discover-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(path.join(dir, 'src'), { recursive: true })
  await mkdir(path.join(dir, 'node_modules/pkg'), { recursive: true })
  await writeFile(path.join(dir, 'src/a.ts'), 'export const x = 1\n')
  await writeFile(path.join(dir, 'node_modules/pkg/b.ts'), 'export const y = 2\n')
  await writeFile(path.join(dir, 'src/huge.cpp'), 'x'.repeat(262145))
  const files = await discoverDeepFiles(dir)
  assert.deepEqual(files.map((file) => file.id), ['src/a.ts'])
})

test('final-verify: intent variants cover remove / explain / files', () => {
  const remove = parseIntent('把导出按钮去掉')
  assert.equal(remove.action, 'remove')
  assert.match(remove.scope, /客户端/)
  const explain = parseIntent('如何导出聊天记录')
  assert.equal(explain.action, 'explain')
  const withFile = parseIntent('帮我改一下 src/app.ts 的初始化逻辑')
  assert.deepEqual(withFile.files, ['src/app.ts'])
})

test('final-verify: semantic language gate and query tokens', () => {
  assert.equal(isChineseQuery('点通知打开会话'), true)
  assert.equal(isChineseQuery('open conversation on notification click'), false)
  assert.ok(queryTokens('点通知打开会话').length > 0)
  assert.equal(queryTokens('').length, 0)
})
