import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { parseIntent } from '../lib/intent.js'
import { buildSyntaxMap } from '../lib/deep-map.js'
import { deepVerifyChange } from '../lib/map-query.js'

test('plain-language intent: action, object, symptom, scope and ambiguities', () => {
  const imp = parseIntent('给会话列表添加置顶按钮')
  assert.equal(imp.action, 'add')
  assert.match(imp.scope, /客户端/)
  assert.ok(imp.object.includes('会话列表') || imp.object.includes('置顶'))
  assert.equal(imp.ambiguous, false)

  const fix = parseIntent('请帮我修复登录后头像不显示的问题')
  assert.equal(fix.action, 'fix')
  assert.equal(fix.symptom, '不显示')
  assert.ok(fix.object.length > 0)

  const change = parseIntent('把设置页的夜间模式开关改成默认开启')
  assert.equal(change.action, 'change')
  assert.ok(change.desired.length > 0)

  const explain = parseIntent('怎么导出聊天记录？')
  assert.equal(explain.action, 'explain')

  const empty = parseIntent('')
  assert.equal(empty.action, 'unknown')
  assert.ok(empty.ambiguities.length >= 1)

  const vague = parseIntent('帮忙看看')
  assert.equal(vague.action, 'unknown')
  assert.ok(vague.ambiguous)
  assert.ok(vague.ambiguities.length >= 2)
})

test('deepVerifyChange reports risk, callers, tests and missing files from the map', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-verify-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'src/a.ts': 'export function calc(x: number) { return x + 1 }\nexport function show(x: number) {\n  return calc(x)\n}\n',
    'tests/a.test.ts': 'import { calc } from "../src/a"\ntest("calc", () => { calc(1) })\n',
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })
  const result = deepVerifyChange(dbPath, { files: ['src/a.ts', 'ghost.ts'], description: '改 calc' })
  assert.equal(result.present.length, 1)
  assert.deepEqual(result.missing, ['ghost.ts'])
  assert.ok(['low', 'medium', 'high'].includes(result.risk))
  assert.ok(result.checks.length >= 1)
  assert.ok(result.warnings.some((warning) => warning.includes('ghost.ts')))
  assert.ok(result.summary.includes('风险'))
  const unknown = deepVerifyChange(dbPath, { files: ['ghost.ts'] })
  assert.equal(unknown.risk, 'unknown')
})
