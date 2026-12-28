import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createRepoWiki } from '../lib/repowiki.js'
import { createAiWiki } from '../lib/ai.js'
import { registerAiTools } from '../lib/ai-tools.js'
import { buildSyntaxMap } from '../lib/deep-map.js'
import { createTranslator } from '../lib/translator.js'

test('workspace_wiki_propose_knowledge rejects invented citations, isolates drafts from formal cards, and promotes cleanly on user approval', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-proposals-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const proj = path.join(dir, 'app')
  const dataDir = path.join(dir, 'data')
  await mkdir(path.join(proj, 'src'), { recursive: true })
  await writeFile(path.join(proj, 'src', 'billing.ts'), 'export function charge(cents: number) {\n  if (cents <= 0) throw new Error("invalid")\n  return cents\n}\n')
  const repo = createRepoWiki({ baseDir: dir, projects: [{ id: 'demo', title: 'Demo', path: 'app' }] })
  await repo.analyze('demo')
  const ai = createAiWiki({ repo, llm: { describe: () => ({ available: false }) }, dataDir, config: { baseDir: dir }, projects: [{ id: 'demo', title: 'Demo', path: 'app' }] })
  const tools = new Map()
  registerAiTools({ tools: { register(def) { tools.set(def.name, def) } } }, ai, ['demo'])
  const propose = tools.get('workspace_wiki_propose_knowledge')

  // 1) Invented citation must be rejected.
  await assert.rejects(
    propose.execute({ title: '假路径', summary: '测试拒收', citations: [{ fileId: 'src/does-not-exist.ts', lineStart: 1 }] }),
    /无法.*核验|拒绝/,
  )

  // 2) Valid citation enters pending proposals WITHOUT touching formal cards.
  const created = JSON.parse((await propose.execute({
    targetKind: 'card',
    cardType: 'pitfall',
    title: '扣费金额必须大于 0',
    summary: 'charge() 传入 0 或负数会直接抛异常。',
    points: ['调用前必须先校验 cents > 0'],
    rationale: '排查订单失败时发现的隐性前置条件',
    citations: [{ fileId: 'src/billing.ts', lineStart: 1, lineEnd: 3 }],
  })).text)
  assert.equal(created.proposal.status, 'pending')
  assert.equal((await ai.data('demo')).cards.length, 0, 'pending draft must not mutate formal cards')
  assert.equal((await ai.data('demo')).proposals.length, 1)
  assert.equal((await ai.status('demo')).pendingProposals, 1)

  // 3) User approves -> promoted into formal cards with origin=manual and pending queue empties.
  const approved = await ai.approveProposal('demo', created.proposal.id)
  assert.equal(approved.cards.length, 1)
  assert.equal(approved.cards[0].title, '扣费金额必须大于 0')
  assert.equal(approved.cards[0].origin, 'manual')
  assert.equal(approved.proposals.length, 0)

  // 4) Reject flow leaves formal cards untouched.
  const second = await ai.proposeKnowledge('demo', {
    targetKind: 'card',
    title: '忽略我',
    summary: '这条将被忽略',
    citations: [{ fileId: 'src/billing.ts', lineStart: 1 }],
  })
  const rejected = await ai.rejectProposal('demo', second.id)
  assert.equal(rejected.cards.length, 1)
  assert.equal(rejected.proposals.length, 0)
})

test('recorded regression feedback automatically warns in both locate() and verify_change()', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-regress-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const proj = path.join(dir, 'app')
  const mapDir = path.join(dir, 'maps')
  await mkdir(path.join(proj, 'src'), { recursive: true })
  await mkdir(mapDir, { recursive: true })
  const code = 'export function syncBillingState(x: number) {\n  return x * 2\n}\n'
  await writeFile(path.join(proj, 'src', 'billing.ts'), code)
  const dbPath = path.join(mapDir, 'demo.sqlite')
  await buildSyntaxMap({
    snapshot: { files: [{ id: 'src/billing.ts', kind: 'source' }] },
    getLines: async () => code.split('\n').map((text, i) => ({ number: i + 1, text })),
    dbPath,
    embedModelDir: false,
  })
  const library = { list: () => [{ id: 'demo', title: 'Demo', path: 'app' }], profile: () => ({ audience: 'developer', preferences: [], terms: [] }), notes: () => [] }
  const tr = createTranslator({
    repo: { getProject: () => ({ snapshot: null }) },
    ai: { search: async () => [] },
    library,
    llm: { describe: () => ({ available: false }) },
    semble: { describe: () => ({ enabled: false }), search: async () => [], related: async () => [] },
    baseDir: dir,
    mapDir,
  })

  // Record a past regression on src/billing.ts
  tr.recordChangeFeedback('demo', {
    files: ['src/billing.ts'],
    description: '上次改精度把分算成了元',
    verdict: 'regressed',
    note: '必须保留整数分计算',
  })

  const check = await tr.verifyChange('demo', { files: ['src/billing.ts'] })
  assert.equal(check.pastRegressions.length, 1)
  assert.match(check.pastRegressions[0].description, /分算成了元/)
  assert.ok(check.warnings.some((w) => w.includes('历史回归预警')))

  const located = await tr.locate('demo', 'syncBillingState 怎么计算')
  assert.equal(located.pastRegressions.length, 1)
  const ticket = await tr.ticket('demo', { observed: '金额不对', desired: '修复 syncBillingState 计算' })
  assert.match(ticket.markdown, /历史回归预警/)
  assert.match(ticket.markdown, /分算成了元/)
})
