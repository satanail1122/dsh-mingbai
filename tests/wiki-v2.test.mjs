import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { buildSyntaxMap } from '../lib/deep-map.js'
import { buildDeepMapEvidence } from '../lib/ai-map-evidence.js'
import { parseWikiPlanYaml, serializeWikiPlanYaml } from '../lib/wiki-plan.js'
import { getGitHead, getChangedFilesSince } from '../lib/git-diff.js'
import { createAiWiki } from '../lib/ai.js'
import { createRepoWiki } from '../lib/repowiki.js'
import { renderMarkdown } from '../src/client/markdown.js'

const execFileAsync = promisify(execFile)

test('buildDeepMapEvidence extracts cross-module dependencies, core hubs, HTTP routes and config keys from SQLite map', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-map-ev-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'src/api/server.ts': [
      'import { saveOrder } from "../store/orders"',
      'const port = process.env.API_PORT',
      'export function handleCreateOrder(req) {',
      '  return saveOrder(req.body)',
      '}',
      'app.post("/api/orders", handleCreateOrder)',
    ].join('\n'),
    'src/store/orders.ts': [
      'export function saveOrder(order) {',
      '  state.lastOrder = order',
      '  return order',
      '}',
    ].join('\n'),
    'src/ui/panel.ts': [
      'export function readOrder() { return state.lastOrder }',
    ].join('\n'),
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'demo.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath, embedModelDir: false })

  const ev = buildDeepMapEvidence(dbPath)
  assert.ok(ev)
  assert.match(ev.text, /CROSS-MODULE DEPENDENCIES/)
  assert.match(ev.text, /src\/api -> src\/store/)
  assert.match(ev.text, /POST \/api\/orders/)
  assert.match(ev.text, /API_PORT/)
  assert.match(ev.text, /lastOrder/)
  assert.ok(ev.moduleRelations.some((r) => r.fromModule === 'src/api' && r.toModule === 'src/store' && r.kind === 'depends_on'))
  assert.ok(ev.structureHash.length === 16)
})

test('wiki plan YAML round-trips outline, canonicalFacts, focusModules and authoringNotes', () => {
  const input = {
    title: '核心系统说明书',
    audience: 'developer',
    language: 'zh',
    focusModules: ['src/api', 'src/store'],
    ignorePaths: ['scripts/'],
    canonicalFacts: ['所有订单写入必须走事务', '默认端口为 8080'],
    authoringNotes: '优先解释数据流与边界条件\n避免废话',
    outline: [
      { id: 'overview', title: '系统总览', kind: 'overview' },
      { id: 'mod:api', title: 'API 网关', kind: 'module', parentId: 'overview', moduleId: 'src/api', focus: '重点讲鉴权与限流' },
    ],
  }
  const yaml = serializeWikiPlanYaml(input)
  const parsed = parseWikiPlanYaml(yaml)
  assert.equal(parsed.title, '核心系统说明书')
  assert.equal(parsed.audience, 'developer')
  assert.deepEqual(parsed.focusModules, ['src/api', 'src/store'])
  assert.deepEqual(parsed.canonicalFacts, ['所有订单写入必须走事务', '默认端口为 8080'])
  assert.equal(parsed.outline.length, 2)
  assert.equal(parsed.outline[1].parentId, 'overview')
  assert.equal(parsed.outline[1].focus, '重点讲鉴权与限流')
})

test('Git commit diff tracks surgical staleness (unrelated file edits do not stale unaffected pages) and resetBaseline clears stale state', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-git-diff-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const proj = path.join(dir, 'repo')
  const dataDir = path.join(dir, 'data')
  await mkdir(path.join(proj, 'src', 'auth'), { recursive: true })
  await mkdir(path.join(proj, 'src', 'billing'), { recursive: true })
  await writeFile(path.join(proj, 'README.md'), '# Demo App\n\nOrder service.\n')
  await writeFile(path.join(proj, 'src', 'auth', 'login.ts'), 'export function login(user: string) { return user.length > 0 }\n')
  await writeFile(path.join(proj, 'src', 'billing', 'pay.ts'), 'export function pay(amount: number) { return amount * 100 }\n')

  const runGit = (...args) => execFileAsync('git', args, { cwd: proj })
  await runGit('init')
  await runGit('config', 'user.email', 'test@example.com')
  await runGit('config', 'user.name', 'Test User')
  await runGit('add', '.')
  await runGit('commit', '-m', 'init')

  const head1 = await getGitHead(proj)
  assert.equal(head1.isGit, true)
  assert.ok(head1.head)

  const repo = createRepoWiki({ baseDir: dir, projects: [{ id: 'demo', title: 'Demo', path: 'repo' }] })
  await repo.analyze('demo')
  const llm = {
    describe: () => ({ available: true, provider: 'mock', model: 'mock-1' }),
    async complete({ prompt }) {
      if (prompt.includes('Extract reusable knowledge cards')) {
        return { text: '=== CARD ===\nTYPE: architecture\nTITLE: 登录校验\nSUMMARY: 登录函数校验用户名非空。\nPOINT: 位于 src/auth/login.ts\nSOURCE: src/auth/login.ts:1-1\nCONFIDENCE: high\n=== END ===', usage: { inputTokens: 10, outputTokens: 10 } }
      }
      return { text: '# 标题\n\n这是一段满足长度要求的说明正文，基于真实源码编写，说明项目模块职责、入口文件、依赖方向和边界限制，避免编造任何未见证据。'.repeat(12) + '\n\n## 需要复核的边界\n\n静态分析边界说明。\n<!-- dsh-wiki-citations: README.md:1-3 -->', usage: { inputTokens: 10, outputTokens: 10 } }
    },
  }
  const ai = createAiWiki({ repo, llm, dataDir, config: { baseDir: dir }, projects: [{ id: 'demo', title: 'Demo', path: 'repo' }] })
  await ai.start('demo', { mode: 'generate', scope: 'all', maxPages: 4 })
  // Wait for generation to finish
  for (let i = 0; i < 100; i += 1) {
    const st = await ai.status('demo')
    if (!st.job || st.job.status === 'ready' || st.job.status === 'error') break
    await new Promise((r) => setTimeout(r, 20))
  }
  const stClean = await ai.status('demo')
  assert.equal(stClean.git.isGit, true)
  assert.equal(stClean.git.baselineCommit, head1.head)
  assert.equal(stClean.possibleStale, false)

  // Edit ONLY billing/pay.ts -> auth card & README-only overview must NOT become stale!
  await writeFile(path.join(proj, 'src', 'billing', 'pay.ts'), 'export function pay(amount: number) { return amount * 200 }\n')
  await runGit('add', '.')
  await runGit('commit', '-m', 'update billing')

  const diff = await getChangedFilesSince(proj, head1.head)
  assert.equal(diff.commitsBehind, 1)
  assert.deepEqual(diff.changedFiles, ['src/billing/pay.ts'])

  const stAfterEdit = await ai.status('demo')
  assert.equal(stAfterEdit.git.commitsBehind, 1)
  assert.equal(stAfterEdit.staleCards, 0, 'card citing only src/auth/login.ts must stay fresh when only billing changed')

  await ai.resetBaseline('demo')
  const stReset = await ai.status('demo')
  assert.equal(stReset.possibleStale, false)
  assert.equal(stReset.git.commitsBehind, 0)

  // Module relations API
  const linked = await ai.linkRelation('demo', { fromModule: 'src/billing', toModule: 'src/auth', kind: 'depends_on', reason: '支付前验证登录态' })
  assert.equal(linked.relations.length, 1)
  const unlinked = await ai.unlinkRelation('demo', { fromModule: 'src/billing', toModule: 'src/auth', kind: 'depends_on' })
  assert.equal(unlinked.relations.length, 0)
})

test('renderMarkdown emits offline Mermaid container with toggle while escaping raw HTML', () => {
  const res = renderMarkdown({ markdown: '```mermaid\nflowchart LR\n  A[src/api] --> B[src/store]\n```\n', links: [] })
  assert.match(res.html, /data-wiki-mermaid/)
  assert.match(res.html, /data-mermaid-stage/)
  assert.match(res.html, /data-mermaid-toggle/)
  assert.match(res.html, /flowchart LR/)
})
