import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { isStaticModelDir, loadStaticModel, dotInt8 } from '../lib/local-embed.js'
import { hasLocalChunks, searchLocalVectors, searchLocalFts, findLocalRelated } from '../lib/local-search.js'
import { buildSyntaxMap } from '../lib/deep-map.js'
import { createSemble } from '../lib/semble.js'
import { resolveSemanticConfig } from '../lib/semantic-config.js'
import { createTranslator } from '../lib/translator.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BUNDLED_MODEL = path.join(HERE, '../models/semble-zh-qwen3-soupe1hn2judge-512d-int8')

test('pure-Node Model2Vec loads bundled safetensors and ranks semantically matching Chinese/English code higher', () => {
  assert.equal(isStaticModelDir(BUNDLED_MODEL), true)
  const model = loadStaticModel(BUNDLED_MODEL)
  assert.equal(model.dim, 512)
  assert.equal(model.vocabSize, 62500)

  const qZh = model.embedInt8('导出账单文件名加日期')
  const vExport = model.embedInt8('export function buildExportInvoiceFilename(date) { return "invoice-" + date + ".csv" }')
  const vLogin = model.embedInt8('export function verifyUserPasswordHash(password, salt) { return sha256(password + salt) }')
  const simExport = dotInt8(qZh, vExport)
  const simLogin = dotInt8(qZh, vLogin)
  assert.ok(simExport > simLogin, `expected export similarity (${simExport}) > login similarity (${simLogin})`)
})

test('SQLite FTS5 + Int8 vector index builds incrementally and runs in milliseconds without uvx or repo snapshot', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-local-search-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const projDir = path.join(dir, 'proj')
  await mkdir(path.join(projDir, 'src'), { recursive: true })
  const files = {
    'src/export.ts': [
      '// 导出账单文件并自动拼接今天日期',
      'export function exportBillToCsv(rows, dateStr) {',
      '  const filename = `bill-${dateStr}.csv`',
      '  return { filename, content: rows.join("\\n") }',
      '}',
      '',
      'export function formatExportDate(ts) {',
      '  return new Date(ts).toISOString().slice(0, 10)',
      '}',
    ].join('\n'),
    'src/auth.ts': [
      '// 用户登录与令牌校验',
      'export function verifyLoginToken(token, secret) {',
      '  if (!token) return false',
      '  return token.startsWith(secret)',
      '}',
    ].join('\n'),
    'src/notify.ts': [
      '// 发送系统弹窗提醒',
      'export function showDesktopPopup(title, body) {',
      '  return { title, body, shown: true }',
      '}',
    ].join('\n'),
  }
  for (const [rel, body] of Object.entries(files)) {
    await writeFile(path.join(projDir, rel), body, 'utf8')
  }
  const mapDir = path.join(dir, 'maps')
  await mkdir(mapDir, { recursive: true })
  const dbPath = path.join(mapDir, 'demo.sqlite')
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].split('\n').map((text, i) => ({ number: i + 1, text }))

  const built = await buildSyntaxMap({ snapshot, getLines, dbPath, embedModelDir: BUNDLED_MODEL })
  assert.ok(built.stats.chunks >= 3, 'chunks should be populated')
  assert.equal(hasLocalChunks(dbPath, { requireVectors: true }), true)

  const t0 = Date.now()
  const vecHits = searchLocalVectors(dbPath, '导出账单文件名', { modelDir: BUNDLED_MODEL, topK: 5 })
  const vecMs = Date.now() - t0
  assert.ok(vecHits.length > 0)
  assert.equal(vecHits[0].file, 'src/export.ts')
  assert.ok(vecMs < 200, `vector search should be fast, took ${vecMs}ms`)

  const ftsHits = searchLocalFts(dbPath, '导出账单 exportBillToCsv', { topK: 5 })
  assert.ok(ftsHits.length > 0)
  assert.equal(ftsHits[0].file, 'src/export.ts')

  const relHits = findLocalRelated(dbPath, 'src/export.ts', 2, { topK: 4 })
  assert.ok(relHits.length > 0)

  // Prove createSemble uses native Model2Vec and NEVER spawns uvx.
  const semCfg = resolveSemanticConfig({}, { profileDir: '', bundledZhModel: BUNDLED_MODEL })
  const semble = createSemble({ command: '/nonexistent/definitely-no-uvx', semantic: semCfg })
  assert.equal(semble.describe().mode, 'native-model2vec')
  const nativeHits = await semble.search(projDir, '登录令牌校验', { topK: 3, dbPath })
  assert.equal(nativeHits[0].file, 'src/auth.ts')

  // Prove translator.locate works with NO in-memory repo snapshot (e.g. right after plugin reload)
  // and fuses AI knowledge cards into knowledgeHints.
  const library = {
    list: () => [{ id: 'demo', title: '演示项目', path: 'proj' }],
    profile: () => ({ audience: 'owner', preferences: [], terms: [] }),
    notes: () => [],
  }
  const fakeRepo = { getProject: () => ({ snapshot: null, status: 'idle' }) }
  const fakeAi = { search: async () => [{ kind: 'card', id: 'card:export-1', type: 'pitfall', title: '导出覆盖风险', summary: '同名账单会覆盖旧文件' }] }
  const tr = createTranslator({ repo: fakeRepo, ai: fakeAi, library, llm: { describe: () => ({ available: false }) }, semble, baseDir: dir, mapDir })
  const located = await tr.locate('demo', '导出账单文件名怎么改')
  assert.ok(located.candidates.some((c) => c.file === 'src/export.ts'))
  assert.equal(located.engine.ftsUsed, true)
  assert.equal(located.engine.semanticMode, 'native-model2vec')
  assert.equal(located.knowledgeHints.length, 1)
  assert.equal(located.knowledgeHints[0].type, 'pitfall')
})
