import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createRepoWiki } from '../lib/repowiki.js'
import { createAiWiki, extractJson, normalizeCitations, buildTargets, dedupeRepeatedMarkdown, buildEvidence, parsePageText } from '../lib/ai.js'
import { registerAiTools } from '../lib/ai-tools.js'
import { parseCardsText } from '../lib/ai.js'
import { createHostLlm } from '../lib/ai-llm.js'

async function setup(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-wiki-ai-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'demo', 'app'), { recursive: true })
  await writeFile(path.join(root, 'demo', 'README.md'), '# Demo project\n\nA tiny service used for AI wiki tests.\n\n管理员初始账号 admin/admin123\n')
  await writeFile(path.join(root, 'demo', 'app', 'main.py'), 'from app.service import run\n\ndef main():\n    return run(" hello ")\n\nif __name__ == "__main__":\n    main()\n')
  await writeFile(path.join(root, 'demo', 'app', 'service.py'), 'def helper(value):\n    """Clean a value."""\n    return value.strip()\n\ndef run(value):\n    return helper(value)\n')
  await writeFile(path.join(root, 'demo', 'pyproject.toml'), '[project]\nname = "demo-ai"\nversion = "0.1.0"\n')
  const repo = createRepoWiki({ baseDir: root, projects: [{ id: 'demo', title: 'Demo AI', path: 'demo' }] })
  await repo.analyze('demo')
  const dataDir = path.join(root, 'data')
  return { root, repo, dataDir }
}

function fakeLlm() {
  const state = { calls: 0, prompts: [], systems: [] }
  const client = {
    state,
    describe() { return { available: true, provider: 'fake', model: 'fake-model' } },
    async complete({ system, prompt, signal }) {
      if (signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'ABORTED' })
      state.calls += 1
      state.prompts.push(prompt)
      state.systems.push(system)
      if (system.includes('knowledge cards')) {
        return { text: JSON.stringify({ cards: [
          { type: 'architecture', title: 'Tiny service boundary', summary: 'Main delegates to a small service.', points: ['main calls run'], tags: ['python'], citations: [{ fileId: 'app/main.py', lineStart: 1, lineEnd: 4 }, { fileId: 'invented.py', lineStart: 1, lineEnd: 2 }], confidence: 'high' },
          { type: 'setup-commands', title: 'Run the module', summary: 'Execute app.main as a module.', points: ['python -m app.main'], tags: ['setup'], citations: [{ fileId: 'app/main.py', lineStart: 6, lineEnd: 7 }], confidence: 'medium' },
        ] }), usage: { inputTokens: 100, outputTokens: 50 }, finishReason: 'stop' }
      }
      return { text: '# Architecture\n\nMain imports the service and delegates cleaning to a helper. This generated paragraph is deliberately long enough to pass the minimum content guard and exercise persistence, citations and rendering across all tests.\n\n## Structure\n\n- `app/main.py` is the entry module.\n- `app/service.py` contains the reusable helper.\n\n## Limits to verify\n\nStatic reading only; no runtime behavior was executed.\n\n<!-- dsh-wiki-citations: app/main.py:1-4 | ../secret.txt:1-9 -->', usage: { inputTokens: 80, outputTokens: 40 }, finishReason: 'stop' }
    },
  }
  return client
}

async function waitReady(ai, id) {
  for (let i = 0; i < 200; i += 1) {
    const job = ai.getJob(id)
    if (!job || job.status !== 'running') return job
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('generation did not settle')
}

test('extractJson tolerates fences and normalizeCitations rejects invented files/ranges', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 })
  assert.equal(extractJson('not json'), null)
  const allowed = new Map([['a.py', 5]])
  const citations = normalizeCitations([{ fileId: 'a.py', lineStart: 2, lineEnd: 99 }, { fileId: 'x.py', lineStart: 1, lineEnd: 2 }], allowed)
  assert.deepEqual(citations, [{ fileId: 'a.py', lineStart: 2, lineEnd: 5 }])
})

test('repeated whole-article or section output is trimmed to the first occurrence', () => {
  const once = '# 标题\n\n开头说明。\n\n## 这能做什么\n\n- 第一点\n\n## 要注意\n\n- 第二点'
  assert.equal(dedupeRepeatedMarkdown(`${once}\n\n${once}`), once)
  assert.equal(dedupeRepeatedMarkdown(`# 标题\n\n开头。\n\n## 一段\n\n内容甲\n\n## 二段\n\n内容乙\n\n## 二段\n\n内容乙`), '# 标题\n\n开头。\n\n## 一段\n\n内容甲\n\n## 二段\n\n内容乙')
})

test('buildTargets is deterministic, bounded, and includes overview/architecture/workflow/module pages', async (t) => {
  const { repo } = await setup(t)
  const snap = repo.getProject('demo').snapshot
  const targets = buildTargets(snap, 4)
  assert.ok(targets.length <= 4)
  assert.equal(targets[0].id, 'overview')
  assert.ok(targets.some((target) => target.id === 'architecture'))
})

test('evidence is bounded, includes real docs/source excerpts, and citations are restricted to shown ranges', async (t) => {
  const { repo } = await setup(t)
  const snapshot = repo.getProject('demo').snapshot
  const evidence = await buildEvidence({ repo, projectId: 'demo', language: 'zh', target: { kind: 'owner-guide' }, snapshot })
  assert.ok(evidence.text.length < 34000, 'evidence must stay bounded even for large projects')
  assert.match(evidence.text, /SOURCE README\.md/)
  assert.match(evidence.text, /A tiny service used for AI wiki tests/)
  assert.ok(!evidence.text.includes('admin123'), 'default credentials must never be sent to the model or cited')
  assert.doesNotMatch(evidence.text, /ALLOWED FILES/)
  assert.match(evidence.text, /EVIDENCE FILES \(cite only these shown lines\)/)
  assert.ok(evidence.ranges instanceof Map)
  assert.ok([...evidence.ranges.values()].every((ranges) => Array.isArray(ranges) && ranges.every((r) => r.start >= 1 && r.end >= r.start)))
  assert.equal(normalizeCitations([{ fileId: 'pyproject.toml', lineStart: 1, lineEnd: 2 }], evidence.ranges).length, 0, 'files never shown may not be cited')
  const clipped = normalizeCitations([{ fileId: 'a.py', lineStart: 1, lineEnd: 10 }], new Map([['a.py', [{ start: 2, end: 4 }, { start: 8, end: 9 }]]]))
  assert.deepEqual(clipped, [{ fileId: 'a.py', lineStart: 2, lineEnd: 4 }, { fileId: 'a.py', lineStart: 8, lineEnd: 9 }])
  const page = parsePageText('# Test\n\nA paragraph long enough to pass the minimum content guard and exercise citation filtering against only evidence lines actually shown to the model. It should keep README citations that fall inside shown ranges and discard a citation to a file that was never shown.\n\nMore body text to reach the minimum size for a page. This is intentionally verbose but still short and purely a test fixture. The evidence restrictions must remain in force after parsing and citation normalization, and the summary should be populated from the first paragraph as before.\n\n<!-- dsh-wiki-citations: pyproject.toml:1-2 | README.md:1-1 -->', snapshot, evidence.ranges)
  assert.ok(page)
  assert.ok(page.citations.every((c) => c.fileId !== 'pyproject.toml'))
  const chinese = parsePageText(`# 测试\n\n${'这是一个足够长的中文说明段落，用来验证带中文路径的文件引用能够被正确解析和保留，而不是被只识别英文字符的规则漏掉。后面再补充一些文字，确保正文长度达到页面解析器的最低要求，同时不会引入任何无关的事实或结论。'.repeat(5)}\n\n<!-- dsh-wiki-citations: docs/部署与使用手册.md:3-4 -->`, snapshot, new Map([['docs/部署与使用手册.md', [{ start: 1, end: 4 }]]]))
  assert.ok(chinese)
  assert.deepEqual(chinese.citations, [{ fileId: 'docs/部署与使用手册.md', lineStart: 3, lineEnd: 4 }])
})

test('AI generation persists pages/cards with validated citations, edits protect manual content, and unchanged update makes no calls', async (t) => {
  const { root, repo, dataDir } = await setup(t)
  const llm = fakeLlm()
  const ai = createAiWiki({ repo, llm, dataDir, config: { maxPages: 3 } })
  const status = await ai.status('demo')
  assert.equal(status.availability.available, true)
  await ai.start('demo', { language: 'zh', scope: 'all', maxPages: 3 })
  const job = await waitReady(ai, 'demo')
  assert.equal(job.status, 'ready')
  assert.ok(job.usage.inputTokens > 0)
  let data = await ai.data('demo')
  assert.equal(data.pages.length, 3)
  assert.ok(data.cards.length >= 2)
  assert.equal(data.pages[0].citations.length, 1, 'only real file/range citations are retained')
  assert.equal(data.pages[0].citations[0].fileId, 'app/main.py')
  assert.ok(data.cards[0].citations.every((citation) => citation.fileId !== 'invented.py'))
  const summaryBefore = data.pages[0].summary
  await ai.edit('demo', 'page', 'overview', { summary: 'Human curated overview' })
  data = await ai.data('demo')
  assert.equal(data.pages[0].origin, 'manual')
  assert.equal(data.pages[0].summary, 'Human curated overview')
  assert.ok(data.pages[0].history.length >= 1)
  assert.ok(data.pages[0].history.at(-1).summary === summaryBefore)
  const callsBefore = llm.state.calls
  await ai.start('demo', { mode: 'update', language: 'zh', scope: 'all', maxPages: 3 })
  const second = await waitReady(ai, 'demo')
  assert.equal(second.status, 'ready')
  assert.equal(llm.state.calls, callsBefore, 'unchanged project must not call the model')
  assert.equal((await ai.data('demo')).pages[0].summary, 'Human curated overview')
  await ai.restore('demo', 'page', 'overview', -1)
  assert.equal((await ai.data('demo')).pages[0].summary, summaryBefore)
  await ai.edit('demo', 'page', 'overview', { summary: 'Manual content must survive bulk regeneration' })
  const callsBeforeBulk = llm.state.calls
  await ai.start('demo', { mode: 'generate', language: 'zh', scope: 'pages', maxPages: 3 })
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(llm.state.calls > callsBeforeBulk)
  assert.equal((await ai.data('demo')).pages[0].summary, 'Manual content must survive bulk regeneration')
  await writeFile(path.join(root, 'demo', 'app', 'service.py'), 'def helper(value):\n    """Clean a value."""\n    return value.strip().lower()\n\ndef run(value):\n    return helper(value)\n')
  await repo.analyze('demo')
  await ai.start('demo', { mode: 'update', language: 'zh', scope: 'pages', maxPages: 3 })
  const third = await waitReady(ai, 'demo')
  assert.equal(third.status, 'ready')
  assert.ok(llm.state.calls > callsBefore, 'changed files must trigger regeneration')
  const callsBeforeAdded = llm.state.calls
  await writeFile(path.join(root, 'demo', 'app', 'added.py'), 'def extra():\n    return 1\n')
  await repo.analyze('demo')
  await ai.start('demo', { mode: 'update', language: 'zh', scope: 'pages', maxPages: 3 })
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(llm.state.calls > callsBeforeAdded, 'a newly added source file must invalidate incremental content')
  await writeFile(path.join(root, 'demo', 'app', 'another.py'), 'def later():\n    return 2\n')
  const changed = await ai.status('demo')
  assert.equal(changed.possibleStale, true)
  assert.ok(changed.stalePages > 0, 'local changes should mark AI content as possibly stale before any paid refresh')
})

test('plain-text card protocol is parsed and AI knowledge can be searched, read by tools, exported and re-imported', async (t) => {
  const { root, repo, dataDir } = await setup(t)
  const raw = '=== CARD ===\nTYPE: architecture\nTITLE: Entry delegates to service\nSUMMARY: The CLI entry calls a small service.\nPOINT: Keep the boundary explicit\nTAG: layering\nSOURCE: app/main.py:1-4\nCONFIDENCE: high\n=== END ==='
  assert.equal(parseCardsText(raw).length, 1)
  const llm = fakeLlm()
  const ai = createAiWiki({ repo, llm, dataDir, config: { baseDir: root, maxPages: 2 }, projects: [{ id: 'demo', path: 'demo' }] })
  await ai.start('demo', { language: 'zh', scope: 'all', maxPages: 2 })
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  const hits = await ai.search('demo', 'Architecture')
  assert.ok(hits.some((hit) => hit.kind === 'page' && hit.id === 'overview'))
  const tools = []
  registerAiTools({ inject(_names, cb) { cb({ tools: { register(def) { tools.push(def); return () => {} } } }) }, effect() {} }, ai, ['demo'])
  assert.deepEqual(tools.map((tool) => tool.name), ['workspace_wiki_projects', 'workspace_wiki_wiki', 'workspace_wiki_propose_knowledge'])
  const listed = JSON.parse((await tools[0].execute({})).text)
  assert.equal(listed.projects[0].projectId, 'demo')
  const found = JSON.parse((await tools[1].execute({ action: 'search', query: 'Architecture' })).text)
  assert.ok(found.results.length > 0)
  const read = JSON.parse((await tools[1].execute({ action: 'read', kind: 'page', id: 'overview' })).text)
  assert.match(read.markdown, /Architecture/)
  assert.ok(read.citations.length > 0)
  await assert.rejects(tools[1].execute({ action: 'read', kind: 'page', id: 'not-there' }), /不存在/)
  const exported = await ai.exportData('demo')
  assert.equal(exported.exported, true)
  const manifest = JSON.parse(await readFile(path.join(root, 'demo', '.dsh-workspace-wiki', 'manifest.json'), 'utf8'))
  assert.equal(manifest.format, 'dsh-workspace-wiki-ai')
  assert.ok(manifest.pages.length === 2)
  assert.match(await readFile(path.join(root, 'demo', '.dsh-workspace-wiki', 'docs', 'overview.md'), 'utf8'), /# Architecture/)
  const original = (await ai.data('demo')).pages[0].summary
  const cardId = (await ai.data('demo')).cards[0].id
  await ai.edit('demo', 'card', cardId, { summary: 'Manually curated card summary' })
  await ai.start('demo', { mode: 'generate', language: 'zh', scope: 'cards', maxPages: 2 })
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  const afterCardRegen = (await ai.data('demo')).cards
  assert.equal(afterCardRegen.filter((card) => card.id === cardId).length, 1, 'manual card id must not be duplicated by regenerated AI card')
  assert.equal(afterCardRegen.find((card) => card.id === cardId).summary, 'Manually curated card summary')
  await ai.edit('demo', 'page', 'overview', { summary: 'Changed locally' })
  // Imported citations are validated again: fabricated file names, null entries and bad ranges are removed.
  const manifestPath = path.join(root, 'demo', '.dsh-workspace-wiki', 'manifest.json')
  const tampered = JSON.parse(await readFile(manifestPath, 'utf8'))
  tampered.pages[0].citations = [null, { fileId: 'not-real.py', lineStart: 1, lineEnd: 2 }, { fileId: 'app/main.py', lineStart: 1, lineEnd: 999 }]
  await writeFile(manifestPath, JSON.stringify(tampered))
  await ai.importData('demo')
  const imported = await ai.data('demo')
  assert.equal(imported.pages[0].summary, original)
  assert.deepEqual(imported.pages[0].citations.map((c) => [c.fileId, c.lineStart, c.lineEnd]), [['app/main.py', 1, 7]])
  assert.ok(imported.pages[0].history.length >= 1, 'import must keep the pre-import version recoverable')
  assert.equal(imported.pages[0].history.at(-1).summary, 'Changed locally')
  // Export must never follow a symlink in the output directory to overwrite a file outside the export.
  const victim = path.join(root, 'victim.txt')
  await writeFile(victim, 'do not touch')
  const docFile = path.join(root, 'demo', '.dsh-workspace-wiki', 'docs', 'overview.md')
  await rm(docFile)
  await symlink(victim, docFile)
  await ai.exportData('demo')
  assert.equal(await readFile(victim, 'utf8'), 'do not touch')
  assert.match(await readFile(docFile, 'utf8'), /# Architecture/)
})

async function waitStatus(ai, id, expected) {
  for (let i = 0; i < 200; i += 1) {
    const job = ai.getJob(id)
    if (job?.status === expected) return job
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error(`job did not reach ${expected}`)
}

test('pausing aborts the active model stream and resuming completes remaining pages/cards', async (t) => {
  const { repo, dataDir } = await setup(t)
  const good = fakeLlm()
  let first = true
  const llm = { describe: good.describe, async complete(options) {
    if (first) {
      first = false
      return new Promise((resolve, reject) => {
        if (options.signal?.aborted) return reject(Object.assign(new Error('stopped'), { code: 'ABORTED' }))
        options.signal?.addEventListener('abort', () => reject(Object.assign(new Error('stopped'), { code: 'ABORTED' })), { once: true })
      })
    }
    return good.complete(options)
  } }
  const ai = createAiWiki({ repo, llm, dataDir, config: { maxPages: 2 } })
  await ai.start('demo', { scope: 'all', maxPages: 2 })
  for (let i = 0; i < 100 && good.state.calls === 0 && first; i += 1) await new Promise((resolve) => setTimeout(resolve, 2))
  ai.control('demo', 'pause')
  const paused = await waitStatus(ai, 'demo', 'paused')
  assert.equal(paused.status, 'paused')
  ai.control('demo', 'resume')
  const done = await waitStatus(ai, 'demo', 'ready')
  assert.equal(done.status, 'ready')
  const data = await ai.data('demo')
  assert.equal(data.pages.length, 2)
  assert.ok(data.cards.length > 0)
})

test('cancelling keeps the job cancelled and leaves any completed content readable', async (t) => {
  const { repo, dataDir } = await setup(t)
  const llm = { describe() { return { available: true, provider: 'fake', model: 'fake-model' } }, complete({ signal }) {
    return new Promise((resolve, reject) => signal?.addEventListener('abort', () => reject(Object.assign(new Error('stopped'), { code: 'ABORTED' })), { once: true }))
  } }
  const ai = createAiWiki({ repo, llm, dataDir, config: { maxPages: 2 } })
  await ai.start('demo', { scope: 'all', maxPages: 2 })
  await new Promise((resolve) => setTimeout(resolve, 20))
  ai.control('demo', 'cancel')
  const cancelled = await waitStatus(ai, 'demo', 'cancelled')
  assert.equal(cancelled.status, 'cancelled')
  assert.deepEqual((await ai.data('demo')).pages, [])
})

test('host LLM adapter throws ABORTED even when a provider stream ends normally after abort', async () => {
  const controller = new AbortController()
  const ctx = {
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fake', model: 'm' }) }
      if (name === 'llm') return { async *stream() { yield { type: 'text-delta', text: '# partial heading\nlong enough text' }; controller.abort(); yield { type: 'text-delta', text: 'more text that must not be accepted as complete' } } }
    },
  }
  const client = createHostLlm(ctx, {})
  await assert.rejects(client.complete({ system: 's', prompt: 'p', signal: controller.signal }), (error) => error.code === 'ABORTED')
})

test('host LLM assembles text once when the stream emits both deltas and a full block-end (no doubling)', async () => {
  const full = '{"ranked":[{"index":0,"confidence":"high","reason":"入口"}],"uncertain":""}'
  const ctx = {
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fake', model: 'm' }) }
      if (name === 'llm') return {
        async *stream() {
          // DSH emits incremental deltas AND a settled block-end carrying the full text.
          yield { type: 'block-start', index: 0, blockType: 'text' }
          yield { type: 'text-delta', index: 0, text: full.slice(0, 20) }
          yield { type: 'text-delta', index: 0, text: full.slice(20) }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: full } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const res = await createHostLlm(ctx, {}).complete({ system: 's', prompt: 'p' })
  assert.equal(res.text, full)
  assert.equal(JSON.parse(res.text).ranked[0].index, 0)
})

test('host LLM joins multiple text blocks in index order and ignores reasoning blocks', async () => {
  const ctx = {
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fake', model: 'm' }) }
      if (name === 'llm') return {
        async *stream() {
          yield { type: 'text-delta', index: 1, text: 'B' }
          yield { type: 'text-delta', index: 0, text: 'A' }
          yield { type: 'reasoning-delta', index: 2, text: 'think' }
          yield { type: 'block-end', index: 1, block: { type: 'text', text: 'B' } }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: 'A' } }
          yield { type: 'block-end', index: 2, block: { type: 'reasoning', text: 'think' } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const res = await createHostLlm(ctx, {}).complete({ system: 's', prompt: 'p' })
  assert.equal(res.text, 'AB')
})

test('host LLM auto-promotes first owner guide to deepseek-v4-pro, passes the exact route, and falls back to the default when unavailable', async () => {
  const seen = []
  let models = [{ id: 'deepseek-flash' }, { id: 'deepseek-v4-pro' }]
  const ctx = {
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) }
      if (name === 'llm') return {
        async listModels() { return models },
        async *stream(options) {
          seen.push(options)
          yield { type: 'text-delta', text: 'ok' }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const client = createHostLlm(ctx, {})
  const strong = await client.selectRoute({ preferStrong: true })
  assert.equal(strong.model, 'deepseek-v4-pro')
  assert.equal(strong.tier, 'strong')
  assert.equal((await client.selectRoute({ preferStrong: false })).model, 'deepseek-flash')
  await client.complete({ system: 's', prompt: 'p', route: strong })
  assert.equal(seen.at(-1).model, 'deepseek-v4-pro')
  models = [{ id: 'deepseek-flash' }]
  const fallback = await createHostLlm(ctx, {}).selectRoute({ preferStrong: true })
  assert.equal(fallback.model, 'deepseek-flash')
  assert.equal(fallback.tier, 'default')
  assert.match(fallback.fallbackReason, /没有更强模型/)
})

test('first owner guide automatically uses the strong route; later updates and cards use the normal default', async (t) => {
  const { repo, dataDir } = await setup(t)
  const base = fakeLlm(); const completeRoutes = []; let selections = 0
  const llm = {
    ...base,
    describe(route) { return { available: true, provider: route?.provider || 'deepseek-account', model: route?.model || 'deepseek-flash', tier: route?.tier || 'default' } },
    async selectRoute({ preferStrong }) { selections += 1; return preferStrong ? { provider: 'deepseek-account', model: 'deepseek-v4-pro', tier: 'strong', source: 'strong-auto' } : { provider: 'deepseek-account', model: 'deepseek-flash', tier: 'default' } },
    async complete(args) { completeRoutes.push(args.route?.model || 'deepseek-flash'); return base.complete(args) },
  }
  const ai = createAiWiki({ repo, llm, dataDir, config: { maxPages: 6 } })
  const first = await ai.start('demo', { audience: 'owner', scope: 'pages' })
  assert.equal(first.routeTier, 'strong')
  assert.equal(first.model, 'deepseek-account/deepseek-v4-pro')
  assert.equal(first.modelPolicy.tier, 'strong')
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(completeRoutes.length >= 4)
  assert.ok(completeRoutes.every((model) => model === 'deepseek-v4-pro'))
  completeRoutes.length = 0
  const update = await ai.start('demo', { audience: 'owner', scope: 'pages', mode: 'update' })
  assert.equal(update.routeTier, 'default')
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(completeRoutes.every((model) => model === 'deepseek-flash'))
  completeRoutes.length = 0
  const again = await ai.start('demo', { audience: 'owner', scope: 'pages', mode: 'generate' })
  assert.equal(again.routeTier, 'strong')
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(completeRoutes.every((model) => model === 'deepseek-v4-pro'))
  completeRoutes.length = 0
  await ai.start('demo', { audience: 'owner', scope: 'cards', mode: 'generate' })
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(completeRoutes.every((model) => model === 'deepseek-flash'))
  assert.ok(selections >= 1)
})

test('a user-selected model overrides the strong route for first and later runs; unknown models are rejected', async (t) => {
  const { repo, dataDir } = await setup(t)
  const base = fakeLlm(); const completeRoutes = []
  const llm = {
    ...base,
    describe(route) { return { available: true, provider: route?.provider || 'deepseek-account', model: route?.model || 'deepseek-flash', tier: route?.tier || 'default' } },
    async selectRoute({ preferStrong }) { return preferStrong ? { provider: 'deepseek-account', model: 'deepseek-v4-pro', tier: 'strong', source: 'strong-auto' } : { provider: 'deepseek-account', model: 'deepseek-flash', tier: 'default' } },
    async catalog() { return { provider: 'deepseek-account', models: [{ id: 'deepseek-flash', label: 'Flash' }, { id: 'deepseek-v4-pro', label: 'Pro' }, { id: 'deepseek-v4-flash', label: 'V4 Flash' }] } },
    async complete(args) { completeRoutes.push(args.route?.model || 'deepseek-flash'); return base.complete(args) },
  }
  const ai = createAiWiki({ repo, llm, dataDir, config: { maxPages: 6 } })
  const status = await ai.status('demo')
  assert.ok(status.models.some((m) => m.id === 'deepseek-v4-flash'))
  // Explicit selection wins over the automatic strong route, even on first owner generate.
  const picked = await ai.start('demo', { audience: 'owner', scope: 'pages', route: { model: 'deepseek-v4-flash' } })
  assert.equal(picked.routeTier, 'selected')
  assert.equal(picked.model, 'deepseek-account/deepseek-v4-flash')
  assert.equal(picked.modelPolicy.tier, 'selected')
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(completeRoutes.length >= 1 && completeRoutes.every((m) => m === 'deepseek-v4-flash'))
  // Later/update generation can also pick a model.
  completeRoutes.length = 0
  const update = await ai.start('demo', { audience: 'owner', scope: 'pages', mode: 'update', route: { model: 'deepseek-flash' } })
  assert.equal(update.routeTier, 'selected')
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  assert.ok(completeRoutes.every((m) => m === 'deepseek-flash'))
  // Unknown model is rejected against the catalog.
  await assert.rejects(ai.start('demo', { audience: 'owner', scope: 'pages', route: { model: 'no-such-model' } }), /不在当前 DSH 模型目录/)
  // No selection keeps the existing automatic strong default.
  const auto = await ai.start('demo', { audience: 'owner', scope: 'pages', mode: 'generate' })
  assert.equal(auto.routeTier, 'strong')
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
})

test('owner-audience generation creates four plain-language targets and includes the user-authored intent as intent, not fact', async (t) => {
  const { repo, dataDir } = await setup(t)
  const llm = fakeLlm()
  const ai = createAiWiki({ repo, llm, dataDir, library: { brief: () => '用户希望：月底能一眼看清钱花去了哪里' }, config: { maxPages: 6 } })
  await ai.start('demo', { audience: 'owner', scope: 'pages', language: 'zh' })
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  const data = await ai.data('demo')
  assert.deepEqual(data.pages.map((p) => p.kind), ['owner-overview', 'owner-guide', 'owner-changes', 'owner-cautions'])
  assert.equal(data.cards.length, 0)
  assert.ok(llm.state.prompts.some((prompt) => prompt.includes('用户亲笔目标') && prompt.includes('月底能一眼看清')))
  assert.ok(llm.state.prompts.some((prompt) => prompt.includes('最高优先级') && prompt.includes('明确说明证据显示')))
  assert.ok(llm.state.prompts.every((prompt) => !prompt.includes('日期归档')), 'prompt template must not leak any one project example into other projects')
  assert.ok(llm.state.prompts.some((prompt) => prompt.includes('Write for the project owner who does not read code')))
  const before = llm.state.systems.length
  await ai.start('demo', { audience: 'owner', scope: 'pages', language: 'en' })
  assert.equal((await waitReady(ai, 'demo')).status, 'ready')
  const englishSystems = llm.state.systems.slice(before)
  assert.ok(englishSystems.some((system) => system.includes('Use plain everyday English')))
  assert.ok(englishSystems.every((system) => !system.includes('Use plain daily Chinese')))
})

test('host LLM catalog lists models from every provider DSH exposes and reports failures without hiding others', async () => {
  const ctx = {
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'aliyun', model: 'qwen4-max' }) }
      if (name === 'llm') return {
        listProviders: () => [{ id: 'aliyun', name: 'Aliyun' }, { id: 'deepseek-account', name: 'DeepSeek' }, { id: 'broken', name: 'Broken' }],
        async listModels(provider) {
          if (provider === 'aliyun') return [{ provider: 'aliyun', id: 'qwen4-max', name: 'qwen4-max' }, { provider: 'aliyun', id: 'deepseek-v4.1-flash-1214', name: 'v4 flash' }]
          if (provider === 'deepseek-account') return [{ id: 'deepseek-flash', name: 'Flash' }]
          throw new Error('missing key')
        },
      }
    },
  }
  const cat = await createHostLlm(ctx, {}).catalog()
  assert.equal(cat.provider, 'aliyun')
  assert.equal(cat.models.length, 3)
  assert.ok(cat.models.some((m) => m.provider === 'aliyun' && m.id === 'qwen4-max'))
  assert.ok(cat.models.some((m) => m.provider === 'deepseek-account' && m.id === 'deepseek-flash'))
  assert.equal(cat.providers.length, 2)
  assert.ok(cat.errors.some((e) => e.provider === 'broken'))
})
