import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import { parseSembleAnchorEnv, resolveSemanticConfig, pickModelForQuery, semanticEnv, semanticCacheFor, semanticCacheRoot } from '../lib/semantic-config.js'
import { createTranslator } from '../lib/translator.js'
import { rankSemanticHits } from '../lib/semantic-rank.js'
import { buildSyntaxMap } from '../lib/deep-map.js'
import { hasMapNodes } from '../lib/map-query.js'
import { recordSemanticCall, semanticCallStats, clearSemanticStats } from '../lib/semantic-stats.js'
import { createSemanticRoute } from '../lib/api.js'

test('semantic config follows dsh-semble profile env and lets Mingbai config override it', () => {
  const patch = [
    '- id: other',
    '  config:',
    '    env:',
    '      SEMBLE_MODEL_NAME: should-not-read',
    '- id: semble-anchor',
    '  config:',
    '    env:',
    '      HF_ENDPOINT: https://hf-mirror.com',
    '      SEMBLE_MODEL_NAME: /models/semble-zh',
    '- id: next',
  ].join('\n')
  const env = parseSembleAnchorEnv(patch)
  assert.equal(env.SEMBLE_MODEL_NAME, '/models/semble-zh')
  assert.equal(env.HF_ENDPOINT, 'https://hf-mirror.com')
  assert.equal(env.SEMBLE_MODEL_NAME.includes('should-not-read'), false)

  const resolved = resolveSemanticConfig({ semantic: { modelByLanguage: { zh: '/models/zh' } } }, { profileDir: '', dshSembleEnv: env })
  assert.equal(resolved.modelName, '/models/semble-zh')
  assert.equal(resolved.hfEndpoint, 'https://hf-mirror.com')
  assert.equal(pickModelForQuery(resolved, '导出文件名在哪里'), '/models/zh')
  assert.equal(pickModelForQuery(resolved, 'where is export file name'), '')
 assert.equal(semanticEnv(resolved, '/models/zh').SEMBLE_MODEL_NAME, '/models/zh')

  const overridden = resolveSemanticConfig({ semantic: { modelName: '/mine/model', enabled: false } }, { profileDir: '', dshSembleEnv: env })
  assert.equal(overridden.modelName, '/mine/model')
  assert.equal(overridden.enabled, false)
})

async function makeMap(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-semantic-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'src/a.ts': 'export function exportFileName(title: string) { return title }\n',
    'src/b.ts': 'export function unrelatedThing(input: string) { return input }\n',
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })
  return { dir, dbPath }
}

test('semantic ranking anchors hits to map nodes and rewards symbol-name matches', async (t) => {
  const { dbPath } = await makeMap(t)
  const hits = [
    { file: 'src/b.ts', startLine: 1, endLine: 1, rankScore: 0.02 },
    { file: 'src/a.ts', startLine: 1, endLine: 1, rankScore: 0.02 },
  ]
  const ranked = rankSemanticHits(dbPath, hits, { query: 'export file name', limit: 2 })
  assert.equal(ranked[0].file, 'src/a.ts')
  assert.equal(ranked[0].mapAnchor.name, 'exportFileName')
  assert.equal(ranked[0].mapAnchor.kind, 'function')
  assert.ok(ranked[0].rankScore > ranked[1].rankScore)
  assert.ok(ranked[0].mapReasons.some((reason) => /符号名匹配|命中function/.test(reason)))
  // No map → still safe, just preserves order by rankScore.
  const plain = rankSemanticHits(null, hits, { query: 'x', limit: 2 })
  assert.equal(plain.length, 2)
})

test('semantic_call stats record, aggregate and clear', async (t) => {
  const { dbPath } = await makeMap(t)
  recordSemanticCall(dbPath, { projectId: 'p1', query: '导出文件名', model: 'm', ms: 100, hits: [{ file: 'src/a.ts', snippet: 'abc' }] })
  recordSemanticCall(dbPath, { projectId: 'p1', query: 'export', model: 'm', ms: 300, hits: [] })
  const stats = semanticCallStats(dbPath, { projectId: 'p1' })
  assert.equal(stats.calls, 2)
  assert.equal(stats.hitRate, 0.5)
  assert.equal(stats.avgMs, 200)
  assert.ok(stats.recent.some((row) => row.lang === 'zh'))
  assert.equal(clearSemanticStats(dbPath, 'p1'), true)
  assert.equal(semanticCallStats(dbPath, { projectId: 'p1' }).calls, 0)
})

test('semantic stats never create an empty shell map DB; hasMapNodes distinguishes real maps', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-semantic-shell-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const missing = path.join(dir, 'no-map.sqlite')
  recordSemanticCall(missing, { projectId: 'p1', query: 'x', hits: [] })
  assert.equal(existsSync(missing), false)
  assert.equal(hasMapNodes(missing), false)
  assert.equal(clearSemanticStats(missing, 'p1'), false)
  assert.equal(existsSync(missing), false)
  const { dbPath } = await makeMap(t)
  assert.equal(hasMapNodes(dbPath), true)
  recordSemanticCall(dbPath, { projectId: 'p1', query: '导出', hits: [{ file: 'src/a.ts' }] })
  assert.equal(semanticCallStats(dbPath, { projectId: 'p1' }).calls, 1)
})

test('semantic HTTP route rejects unregistered projectId when library is provided', async () => {
  const translator = { describe: () => ({}), semanticStats: (id) => ({ projectId: id }), clearSemanticStats: () => true }
  const library = { list: () => [{ id: 'p1' }] }
  const route = createSemanticRoute({ translator, library })
  async function invoke(body) {
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    req.method = 'POST'
    let status, output = ''
    const res = { writableEnded: false, writeHead(code) { status = code }, end(bytes) { this.writableEnded = true; output = bytes ? Buffer.from(bytes).toString('utf8') : '' } }
    await route(req, res)
    return { status, body: output ? JSON.parse(output) : null }
  }
  assert.equal((await invoke({ action: 'stats', projectId: 'p1' })).status, 200)
  assert.equal((await invoke({ action: 'stats', projectId: '../evil' })).status, 400)
  assert.equal((await invoke({ action: 'clearStats', projectId: 'unknown' })).status, 400)
  assert.equal((await invoke({ action: 'status' })).status, 200)
})

test('semantic HTTP action: POST only, validates body and reports status/stats', async () => {
  const calls = []
  const translator = {
    describe: () => ({ engine: 'test-semantic', model: 'm' }),
    semanticStats: (id) => { calls.push(['stats', id]); return { projectId: id, calls: 3, hitRate: 0.5 } },
    clearSemanticStats: (id) => { calls.push(['clear', id]); return true },
  }
  const route = createSemanticRoute({ translator })
  async function invoke(method, body) {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))])
    req.method = method
    let status, output = ''
    const res = { writableEnded: false, writeHead(code) { status = code }, end(bytes) { this.writableEnded = true; output = bytes ? Buffer.from(bytes).toString('utf8') : '' } }
    await route(req, res)
    return { status, body: output ? JSON.parse(output) : null }
  }
  assert.equal((await invoke('GET')).status, 405)
  assert.equal((await invoke('POST', 'bad')).status, 400)
  assert.equal((await invoke('POST', { action: 'stats' })).status, 400)
  assert.equal((await invoke('POST', { action: 'status' })).status, 200)
  assert.equal((await invoke('POST', { action: 'stats', projectId: 'p1' })).body.calls, 3)
  assert.equal((await invoke('POST', { action: 'clearStats', projectId: 'p1' })).body.cleared, true)
  assert.equal((await invoke('POST', { action: 'nope' })).status, 400)
  assert.equal(calls.length, 2)
})

test('semble.stop() refuses new calls after the plugin is disabled', async () => {
  const { createSemble } = await import('../lib/semble.js')
  const semble = createSemble({ semantic: { enabled: true } })
  semble.stop()
  await assert.rejects(semble.search('/tmp', 'x'), (error) => error.code === 'ABORTED')
})

test('write routes reject non-JSON bodies and cross-origin requests', async () => {
  const translator = { describe: () => ({}), semanticStats: () => ({}), clearSemanticStats: () => true }
  const route = createSemanticRoute({ translator, library: { list: () => [{ id: 'p1' }] } })
  async function invoke(headers, body) {
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    req.method = 'POST'; req.headers = headers
    let status, output = ''
    const res = { writableEnded: false, writeHead(code) { status = code }, end(bytes) { this.writableEnded = true; output = bytes ? Buffer.from(bytes).toString('utf8') : '' } }
    await route(req, res)
    return { status, body: output ? JSON.parse(output) : null }
  }
  assert.equal((await invoke({ 'content-type': 'application/x-www-form-urlencoded', host: '127.0.0.1:9' }, { action: 'stats', projectId: 'p1' })).status, 415)
  assert.equal((await invoke({ 'content-type': 'application/json', host: '127.0.0.1:9', origin: 'http://evil.example' }, { action: 'stats', projectId: 'p1' })).status, 403)
  assert.equal((await invoke({ 'content-type': 'application/json', host: '127.0.0.1:9', origin: 'http://127.0.0.1:9' }, { action: 'stats', projectId: 'p1' })).status, 200)
})

test('semantic caches are isolated per model and from dsh-semble; UI override applies to both languages', () => {
  const semanticA = { cacheLocation: '/tmp/mingbai-cache-root', modelByLanguage: { zh: '/models/a', en: 'minishlab/blink-code-16M-int8' } }
  const envZh = semanticEnv(semanticA, semanticA.modelByLanguage.zh)
  const envEn = semanticEnv(semanticA, semanticA.modelByLanguage.en)
  assert.notEqual(envZh.SEMBLE_CACHE_LOCATION, envEn.SEMBLE_CACHE_LOCATION)
  assert.ok(envZh.SEMBLE_CACHE_LOCATION.startsWith('/tmp/mingbai-cache-root' + path.sep))
  assert.ok(envEn.SEMBLE_CACHE_LOCATION.startsWith('/tmp/mingbai-cache-root' + path.sep))
  // Same model → stable folder; default cache root never points at dsh-semble's cache.
  assert.equal(semanticCacheFor(semanticA, '/models/a'), semanticCacheFor(semanticA, '/models/a'))
  assert.ok(semanticCacheRoot({}).includes(path.join('.dsh', 'workspace-wiki-data', 'semble-cache')))

  const override = resolveSemanticConfig({ semantic: { modelByLanguage: { zh: '/models/zh' }, candidates: [{ label: 'A', model: '/models/a' }] } }, { profileDir: '', dshSembleEnv: {}, override: { model: '/models/a' } })
  assert.equal(override.overrideModel, '/models/a')
  assert.equal(pickModelForQuery(override, '导出文件名'), '/models/a')
  assert.equal(pickModelForQuery(override, 'where is export'), '/models/a')
  const auto = resolveSemanticConfig({ semantic: { modelByLanguage: { zh: '/models/zh' }, candidates: [{ label: 'A', model: '/models/a' }] } }, { profileDir: '', dshSembleEnv: {}, override: { model: 'auto' } })
  assert.equal(pickModelForQuery(auto, '导出文件名'), '/models/zh')
  assert.equal(auto.candidates.length, 1)
})

test('searchCode applies map-anchor reranking to Chinese only and reports engine info', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-semantic-lang-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'proj', 'src'), { recursive: true })
  const aText = 'export function exportFileName(title: string) { return title }\n'
  const bText = 'export function unrelatedThing(input: string) { return input }\n'
  await writeFile(path.join(root, 'proj', 'src/a.ts'), aText)
  await writeFile(path.join(root, 'proj', 'src/b.ts'), bText)
  const mapDir = path.join(root, 'maps')
  await mkdir(mapDir, { recursive: true })
  const snapshot = { files: [{ id: 'src/a.ts', kind: 'source' }, { id: 'src/b.ts', kind: 'source' }] }
  const lines = { 'src/a.ts': aText, 'src/b.ts': bText }
  const getLines = async (id) => lines[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  await buildSyntaxMap({ snapshot, getLines, dbPath: path.join(mapDir, 'p1.sqlite') })
  // Semble returns the unrelated file first; map ranking should only reorder for Chinese queries.
  const raw = [
    { file: 'src/b.ts', startLine: 1, endLine: 1, score: 0.9, snippet: bText },
    { file: 'src/a.ts', startLine: 1, endLine: 1, score: 0.5, snippet: aText },
  ]
  const semble = {
    describe: () => ({ enabled: true, model: 'model-x' }),
    modelForQuery: () => 'model-x',
    search: async () => raw,
    related: async () => [],
  }
  const library = { list: () => [{ id: 'p1', path: 'proj' }], profile: () => ({}) }
  const tr = createTranslator({ repo: {}, ai: { search: async () => [] }, library, llm: { describe: () => ({ available: false }) }, semble, baseDir: root, mapDir })
  const zh = await tr.searchCode('p1', 'exportFileName 在哪里定义', { topK: 2 })
  assert.equal(zh.hits[0].file, 'src/a.ts')
  assert.equal(zh.engine.rerank.applied, true)
  assert.equal(zh.engine.semanticModel, 'model-x')
  const en = await tr.searchCode('p1', 'where is exportFileName defined', { topK: 2 })
  assert.equal(en.hits[0].file, 'src/b.ts', 'English keeps Semble order (no map rerank)')
  assert.equal(en.engine.rerank.applied, false)
})

test('semantic route setModel validates against candidates and updates the active model', async () => {
  const calls = []
  const translator = { describe: () => ({ candidates: [{ label: 'A', model: '/models/a' }], overrideModel: 'auto' }), semanticStats: () => ({}), clearSemanticStats: () => true }
  const route = createSemanticRoute({ translator, library: { list: () => [] }, setSemanticModel: (model) => { calls.push(model); return { model, overrideModel: model } } })
  async function invoke(body) {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]); req.method = 'POST'
    let status, output = ''
    const res = { writableEnded: false, writeHead(code) { status = code }, end(bytes) { this.writableEnded = true; output = bytes ? Buffer.from(bytes).toString('utf8') : '' } }
    await route(req, res)
    return { status, body: output ? JSON.parse(output) : null }
  }
  assert.equal((await invoke({ action: 'setModel', model: '/not/listed' })).status, 400)
  assert.equal((await invoke({ action: 'setModel', model: '/models/a' })).status, 200)
  assert.equal((await invoke({ action: 'setModel', model: 'auto' })).status, 200)
  assert.deepEqual(calls, ['/models/a', 'auto'])
})

test('bundled static model becomes the unified offline default only when nothing else is pinned', async () => {
  const { resolveSemanticConfig } = await import('../lib/semantic-config.js')
  const bundled = '/opt/mingbai/models/semble-zh-qwen3-soupe1hn2judge-512d-int8'
  const plain = resolveSemanticConfig({}, { profileDir: '', bundledZhModel: bundled })
  assert.equal(plain.modelByLanguage.zh, bundled, 'no user config -> zh queries use the bundled model')
  assert.equal(plain.modelByLanguage.en, bundled, 'English also uses the bundled model so offline/intranet setups never hit HuggingFace')
  assert.equal(plain.modelName, bundled)
  const pinned = resolveSemanticConfig({ semantic: { modelName: 'my/model' } }, { profileDir: '', bundledZhModel: bundled })
  assert.equal(pinned.modelByLanguage.zh, undefined, 'an explicit modelName wins over the bundle')
  const custom = resolveSemanticConfig({ semantic: { modelByLanguage: { zh: 'my/zh' } } }, { profileDir: '', bundledZhModel: bundled })
  assert.equal(custom.modelByLanguage.zh, 'my/zh', 'an explicit zh mapping wins')
  const none = resolveSemanticConfig({}, { profileDir: '' })
  assert.equal(none.modelByLanguage.zh, undefined, 'without a bundled file nothing changes')
})
