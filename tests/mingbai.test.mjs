import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRepoWiki } from '../lib/repowiki.js'
import { createLibrary } from '../lib/library.js'
import { createTranslator } from '../lib/translator.js'
import { installPersonalContext } from '../lib/context.js'
import { folderNameFromPath } from '../src/client/utils.js'

async function setup(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mingbai-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'notes', 'ui'), { recursive: true })
  await writeFile(path.join(root, 'notes', 'ui', 'ExportButton.tsx'), 'export function ExportButton() {\n  return <button className="export-small">导出</button>\n}\n')
  await writeFile(path.join(root, 'notes', 'export.ts'), 'export function exportFileName(title: string) {\n  return title.replace(/ /g, "-") + ".md"\n}\n')
  await writeFile(path.join(root, 'notes', 'save.ts'), 'export function saveNote(note) {\n  store.add(note)\n  return note\n}\n')
  await writeFile(path.join(root, 'notes', 'app.ts'), 'import { saveNote } from "./save"\nexport function syncList(list: unknown[], note: unknown) {\n  return saveNote(note)\n}\n')
  const library = createLibrary({ baseDir: root, dataDir: path.join(root, '.data') })
  const added = library.addProject({ path: 'notes', title: '记账本', intent: '记录开销' })
  const repo = createRepoWiki({ baseDir: root, projects: library.list() })
  await repo.analyze(added.project.id)
  return { root, library, repo, id: added.project.id }
}

test('native folder display names work for POSIX, Windows, trailing slashes, and empty paths', () => {
  assert.equal(folderNameFromPath('/Users/me/Projects/my-app/'), 'my-app')
  assert.equal(folderNameFromPath('C:\\Users\\me\\Documents\\我的工具'), '我的工具')
  assert.equal(folderNameFromPath(''), '')
})

test('personal library adds a folder without config, saves goals/notes and never overwrites manual content', async (t) => {
  const { root, library, id } = await setup(t)
  assert.equal(id.startsWith('mine-'), true)
  assert.equal(library.addProject({ path: 'notes' }).existing, true)
  library.updateProject(id, { title: '我的记账本', goal: '月底看清钱花去哪了', nonGoals: '不做多人共享', terms: [{ myTerm: '账单页', actual: '导出清单页面' }], contextEnabled: true })
  const note = library.addNote(id, { kind: 'pitfall', text: '导出的文件名不能覆盖已有文件' })
  assert.match(library.brief(id), /月底看清钱花去哪了/)
  assert.match(library.brief(id), /账单页 → 导出清单页面/)
  assert.match(library.brief(id), /不能覆盖已有文件/)
  library.addNote(id, { text: '第二条' })
  assert.equal(library.notes(id).length, 2)
  library.deleteNote(id, note.id)
  assert.equal(library.notes(id).length, 1)
  assert.throws(() => library.addProject({ path: 'missing-folder' }), /不存在/)
  library.removeProject(id)
  assert.equal(library.list().length, 0)
  assert.equal(library.addProject({ path: 'notes' }).existing, true)
  assert.throws(() => library.addProject({ path: '' }), /请选择/)
  assert.ok(root)
  const longPrefs = library.updateProject(id, { preferences: Array.from({ length: 12 }, (_, i) => `偏好${i + 1}`) })
  assert.equal(longPrefs.truncated, true)
  assert.equal(library.profile(id).preferences.length, 10)
  const longNote = library.addNote(id, { kind: 'idea', text: 'x'.repeat(8100) })
  assert.equal(longNote.truncated, true)
  assert.equal(longNote.text.length, 8000)
})

test('translator combines exact text anchors with filtered Semble recall and writes an acceptance handoff', async (t) => {
  const { root, library, repo, id } = await setup(t)
  const calls = []
  const semble = {
    describe: () => ({ engine: 'test-semble', enabled: true }),
    async related(_repoRoot, file, _line) {
      return file === 'export.ts' ? [{ file: 'app.ts', startLine: 1, endLine: 3, score: 0.02 }] : []
    },
    async search(repoRoot, query) {
      calls.push(query)
      return [
        { file: 'export.ts', startLine: 1, endLine: 3, score: 0.019, snippet: 'ignored stale snippet' },
        { file: 'save.ts', startLine: 2, endLine: 3, score: 0.018, snippet: 'semantic hit later in file' },
        { file: 'client.js', startLine: 1, endLine: 3, score: 0.05, snippet: 'generated noise' },
        { file: 'export.ts', startLine: 900, endLine: 905, score: 0.04, snippet: 'stale semantic hit beyond current file' },
        { file: '../outside.ts', startLine: 1, endLine: 2, score: 0.06, snippet: 'outside' },
      ]
    },
  }
  const llm = {
    describe: () => ({ available: true }),
    async complete({ system }) {
      if (system.includes('Rewrite')) return { text: '["export file name add date"]' }
      if (system.includes('rank code-location')) return { text: '{"ranked":[{"index":0,"confidence":"high","reason":"导出功能附近"}],"uncertain":""}' }
      return { text: '结论：导出的文件名目前由标题生成。' }
    },
  }
  const ai = { search: async () => [{ kind: 'card', id: 'card:1', title: '导出命名约定', summary: '文件名', snippet: '文件名' }] }
  const translator = createTranslator({ repo, ai, library, llm, semble, baseDir: root })
  library.addNote(id, { kind: 'decision', text: '同一天重复导出不要覆盖原文件' })
  const located = await translator.locate(id, '导出按钮太小，我希望导出文件名加上日期')
  assert.ok(calls.length >= 1)
  assert.equal(located.candidates.some((c) => c.file === 'client.js'), false, 'generated bundle is filtered')
  assert.equal(located.candidates.some((c) => c.file.includes('outside')), false, 'outside path is filtered')
  assert.equal(located.candidates.some((c) => c.startLine >= 900), false, 'stale semantic line must never be remapped to EOF as evidence')
  assert.ok(located.candidates.some((c) => c.file === 'export.ts'))
  assert.ok(located.candidates.some((c) => c.file === 'save.ts' && c.sources.includes('semble')), 'semantic hits beyond line 1 must survive validation and fusion')
  assert.ok(located.candidates.some((c) => c.file === 'ui/ExportButton.tsx' && c.anchor === 'literal'))
  const ticket = await translator.ticket(id, { observed: '导出的文件名只有标题', desired: '导出的文件名前面带今天日期', acceptance: '下载文件名能看到今天日期\n原文件内容不受影响' })
  assert.equal(ticket.status, 'candidates')
  assert.match(ticket.markdown, /## 我怎样验收/)
  assert.match(ticket.markdown, /- \[ \] 下载文件名能看到今天日期/)
  assert.match(ticket.markdown, /export\.ts/)
  assert.match(ticket.markdown, /不是保证正确的修改位置/)
  assert.match(ticket.markdown, /同一天重复导出不要覆盖原文件/)
  assert.match(ticket.markdown, /很可能还要一起改或核对的地方/)
  assert.ok(ticket.related.some((r) => r.file === 'app.ts' || r.file === 'save.ts'), 'ripple map must include connected upstream/downstream files')
  const answer = await translator.ask(id, '导出在哪里做的')
  assert.match(answer.answer, /导出的文件名/)
  assert.equal(answer.sources[0].title, '导出命名约定')
})

test('personal brief stays folder-private while the auto-route rule is global and lists only ready projects', async (t) => {
  const { root, library, repo, id } = await setup(t)
  library.updateProject(id, { goal: '看清每一笔钱', contextEnabled: true })
  const mapDir = path.join(root, 'maps')
  await mkdir(mapDir, { recursive: true })
  const sections = new Map()
  const systemPrompt = {
    section(def) { sections.set(def.name, def); return () => { sections.delete(def.name) } },
    getSectionOrder(name) { return ({ TOOL_REPORT: 2900, TOOL_BASH: 1000 })[name] || 0 },
  }
  const agent = { session: { header: { cwd: path.join(root, 'notes') } }, ctx: { inject(_n, cb) { cb({ systemPrompt }) } } }
  const ctx = { on() { return () => {} }, inject(_n, cb) { cb({ agents: { list: () => [agent] } }) } }
  const dispose = installPersonalContext(ctx, { library, baseDir: root, mapDir })

  // No map yet: brief works, auto-route is silent.
  assert.match(sections.get('mingbai:personal-project').text(), /看清每一笔钱/)
  assert.equal(sections.get('mingbai:auto-route').text(), '')

  const { buildSyntaxMap } = await import('../lib/deep-map.js')
  await buildSyntaxMap({ snapshot: { files: [{ id: 'notes/a.ts', kind: 'source' }] }, getLines: async () => [{ number: 1, text: 'export function save() {}' }], dbPath: path.join(mapDir, `${id}.sqlite`) })
  const route = sections.get('mingbai:auto-route')
  assert.ok(route.order < systemPrompt.getSectionOrder('TOOL_BASH'), 'auto-route must be placed before the tool docs')
  assert.match(route.text(), /自动使用规则/)
  assert.match(route.text(), /workspace_wiki_locate/)
  assert.match(route.text(), /没提“明白”/)
  assert.match(route.text(), /1 节点/)
  assert.match(route.text(), /workspace_wiki_resources/)
  assert.match(sections.get('mingbai:personal-project').text(), /看清每一笔钱/)

  // Outside the project: personal brief disappears; the global rule + project index appear, but never the private notes.
  agent.session.header.cwd = path.join(root, 'somewhere-else')
  assert.equal(sections.get('mingbai:personal-project').text(), '')
  assert.match(sections.get('mingbai:auto-route').text(), /全局/)
  assert.match(sections.get('mingbai:auto-route').text(), new RegExp(id))
  assert.match(sections.get('mingbai:auto-route').text(), /workspace_wiki_projects/)
  assert.doesNotMatch(sections.get('mingbai:auto-route').text(), /看清每一笔钱/)

  // Inside a subfolder: matched-project rule again.
  agent.session.header.cwd = path.join(root, 'notes', 'ui')
  assert.match(sections.get('mingbai:auto-route').text(), /自动使用规则｜记账本/)

  // Opt-out removes both the brief and the route (also from the global list).
  library.updateProject(id, { contextEnabled: false })
  assert.equal(sections.get('mingbai:personal-project').text(), '')
  assert.equal(sections.get('mingbai:auto-route').text(), '')
  library.updateProject(id, { contextEnabled: true })
  assert.match(sections.get('mingbai:auto-route').text(), /workspace_wiki_locate/)

  // Config switch turns the route off without hiding the private brief.
  dispose()
  assert.equal(sections.size, 0)
  const sections2 = new Map()
  const agent2 = { session: { header: { cwd: path.join(root, 'notes') } }, ctx: { inject(_n, cb) { cb({ systemPrompt: { section(def) { sections2.set(def.name, def) }, getSectionOrder: () => 1000 } }) } } }
  const ctx2 = { on() { return () => {} }, inject(_n, cb) { cb({ agents: { list: () => [agent2] } }) } }
  installPersonalContext(ctx2, { library, baseDir: root, mapDir, autoRoute: false })
  assert.equal(sections2.get('mingbai:auto-route').text(), '')
  assert.match(sections2.get('mingbai:personal-project').text(), /看清每一笔钱/)
  assert.ok(repo)
})

test('updateProject with an over-long title truncates instead of crashing (TDZ regression)', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mingbai-title-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'notes'))
  const lib = createLibrary({ baseDir: root, dataDir: path.join(root, '.data') })
  const added = lib.addProject({ path: 'notes', title: '记账本' })
  const longTitle = '很'.repeat(120)
  const result = lib.updateProject(added.project.id, { title: longTitle, goal: 'x'.repeat(5000) })
  assert.equal(result.truncated, true)
  assert.equal(result.project.title.length, 80)
  assert.equal(result.profile.goal.length, 4000)
})

test('personal data can be backed up and restored, and a corrupt library file is preserved instead of silently cleared', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mingbai-data-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dataDir = path.join(root, '.data'); const out = path.join(root, 'backups')
  await mkdir(out); await mkdir(path.join(root, 'notes'))
  const lib = createLibrary({ baseDir: root, dataDir })
  const added = lib.addProject({ path: 'notes', title: '记账本' })
  lib.updateProject(added.project.id, { goal: '看清每一笔钱', terms: [{ myTerm: '账单页', actual: '导出清单页面' }] })
  lib.addNote(added.project.id, { kind: 'decision', text: '导出文件名必须带日期' })
  const backup = lib.backupData(out)
  assert.match(backup.backupFile, /明白-backup-.*\.json/)
  assert.equal((await readdir(out)).length, 1)
  lib.addNote(added.project.id, { kind: 'idea', text: '这条会在恢复后消失' })
  assert.equal(lib.notes(added.project.id).length, 2)
  lib.restoreData(out)
  const fresh = createLibrary({ baseDir: root, dataDir })
  assert.equal(fresh.notes(added.project.id).length, 1)
  assert.match(fresh.profile(added.project.id).goal, /看清每一笔钱/)
  assert.ok((await readdir(dataDir)).some((name) => name === 'library.json.bak'))
  await writeFile(path.join(dataDir, 'library.json'), '{ this is not json', 'utf8')
  const corruptLib = createLibrary({ baseDir: root, dataDir })
  assert.ok(corruptLib.corruptFiles.length > 0)
  assert.ok((await readdir(dataDir)).some((name) => name.includes('.corrupt-')))
  assert.equal(corruptLib.list().length, 0)
  corruptLib.addProject({ path: 'notes', title: '新账本' })
  const after = JSON.parse(await readFile(path.join(dataDir, 'library.json'), 'utf8'))
  assert.equal(after.version, 1)
})

test('deleteProject purges the library entry, map DB, AI docs, notes and the managed reminder block without touching source files', async (t) => {
  const { root, library, repo, id } = await setup(t)
  const { createAiWiki } = await import('../lib/ai.js')
  const { createMapJobs } = await import('../lib/map-jobs.js')
  const { createLibraryRoute } = await import('../lib/api.js')
  const { buildSyntaxMap } = await import('../lib/deep-map.js')
  const { readFile, writeFile, mkdir, stat } = await import('node:fs/promises')
  const { Readable } = await import('node:stream')
  const dataDir = path.join(root, '.data')
  const mapDir = path.join(root, '.maps')
  await mkdir(mapDir, { recursive: true })
  await mkdir(dataDir, { recursive: true })
  const projectRoot = path.join(root, 'notes')
  await writeFile(path.join(projectRoot, 'notes.ts'), 'export function keepMe() { return 1 }\n')
  const mapDb = path.join(mapDir, `${id}.sqlite`)
  const snapshot = { files: [{ id: 'notes.ts', kind: 'source' }] }
  await buildSyntaxMap({ snapshot, getLines: async () => [{ number: 1, text: 'export function keepMe() { return 1 }' }], dbPath: mapDb })
  await writeFile(path.join(projectRoot, 'agent.md'), `# 项目说明\n保留我的内容\n\n<!-- MINGBAI-MAP:BEGIN -->\n旧提醒\n<!-- MINGBAI-MAP:END -->\n`)
  const ai = createAiWiki({ repo, llm: { describe: () => ({ available: false }) }, dataDir })
  const maps = createMapJobs({ repo, library, mapDir, reminder: false, baseDir: root })
  const route = createLibraryRoute({ library, repo, ai, mapJobs: maps, baseDir: root, mapDir, semanticCacheRoot: path.join(root, 'semble-cache') })
  async function call(body) {
    const req = Readable.from([Buffer.from(JSON.stringify({ ...body, projectId: id }))]); req.method = 'POST'; req.headers = { 'content-type': 'application/json' }
    let status; let output = ''
    const res = { writableEnded: false, writeHead(code) { status = code }, end(bytes) { this.writableEnded = true; output = bytes ? Buffer.from(bytes).toString('utf8') : '' } }
    await route(req, res)
    return { status, body: output ? JSON.parse(output) : null }
  }
  assert.equal((await call({ action: 'deleteProject' })).status, 400, 'confirm required')
  const ok = await call({ action: 'deleteProject', confirm: true })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.purged, true)
  assert.equal(library.list().some((p) => p.id === id), false)
  await assert.rejects(stat(mapDb))
  const text = await readFile(path.join(projectRoot, 'agent.md'), 'utf8')
  assert.ok(text.includes('保留我的内容'))
  assert.equal(text.includes('MINGBAI-MAP'), false)
  assert.equal((await readFile(path.join(projectRoot, 'notes.ts'), 'utf8')).includes('keepMe'), true)
})

test('dual audience mode switches context and ticket wording, and tools resolve relative project paths against baseDir', async (t) => {
  const { root, library, id } = await setup(t)
  const { registerAiTools } = await import('../lib/ai-tools.js')
  const { buildSyntaxMap } = await import('../lib/deep-map.js')
  const { deepMapSummary } = await import('../lib/map-query.js')
  const mapDir = path.join(root, 'maps')
  await mkdir(mapDir, { recursive: true })
  const dbPath = path.join(mapDir, `${id}.sqlite`)
  await buildSyntaxMap({ snapshot: { files: [{ id: 'notes/a.ts', kind: 'source' }] }, getLines: async () => [{ number: 1, text: 'export function save() {}' }], dbPath })
  const firstSummary = deepMapSummary(dbPath)
  const secondSummary = deepMapSummary(dbPath)
  assert.deepEqual(firstSummary, secondSummary)
  assert.equal(firstSummary.nodes, 1)

  library.updateProject(id, { audience: 'developer', goal: '优化接口延迟' })
  assert.equal(library.profile(id).audience, 'developer')
  const sections = new Map()
  const systemPrompt = { section(def) { sections.set(def.name, def); return () => sections.delete(def.name) }, getSectionOrder: () => 1000 }
  const agent = { session: { header: { cwd: path.join(root, 'notes') } }, ctx: { inject(_n, cb) { cb({ systemPrompt }) } } }
  const ctx = { on() { return () => {} }, inject(_n, cb) { cb({ agents: { list: () => [agent] } }) } }
  installPersonalContext(ctx, { library, baseDir: root, mapDir })
  assert.match(sections.get('mingbai:auto-route').text(), /开发者模式/)
  assert.doesNotMatch(sections.get('mingbai:auto-route').text(), /用户不是程序员/)

  // Relative path in configured projects must resolve against baseDir in registerAiTools.
  const tools = new Map()
  const relLib = { list: () => [{ id: 'rel-proj', title: '相对项目', path: 'notes' }], profile: () => ({}) }
  const toolCtx = {
    agents: { currentInitiator: () => ({ cwd: path.join(root, 'notes', 'ui') }) },
    tools: { register(def) { tools.set(def.name, def) } },
  }
  registerAiTools(toolCtx, { search: async () => [] }, ['rel-proj'], null, relLib, { mapDir, baseDir: root })
  const res = JSON.parse((await tools.get('workspace_wiki_projects').execute()).text)
  assert.equal(res.projects[0].current, true, 'cwd inside relative project path must be detected using baseDir')
})
