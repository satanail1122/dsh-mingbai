import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRepoWiki } from '../lib/repowiki.js'
import { buildNavigationIndex } from '../lib/navigation-index.js'
import { createTranslator } from '../lib/translator.js'
import { registerAiTools } from '../lib/ai-tools.js'
import { installMapReminder } from '../lib/map-reminder.js'
import { buildSyntaxMap } from '../lib/deep-map.js'
import { deepNavigationInfo } from '../lib/map-query.js'

async function setup(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-nav-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dir = path.join(root, 'demo')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'NotificationPopup.qml'), [
    'import QtQuick', 'Item {', ' id: root', ' signal activated()', ' Rectangle {',
    '  MouseArea {', '   onClicked: root.activated()', '  }', ' }', '}', '',
  ].join('\n'))
  await writeFile(path.join(dir, 'App.qml'), [
    'import QtQuick', 'Item {', ' function navigate(target) {', '  mainWin.openConversationAtSeq(1, 2)', '  var t = Router.makeTarget("message", 1, { messageSeq: 2 })', '  return t', ' }',
    ' function setup() {', '  p.activated.connect(function() {', '   app.navigate(1)', '  })', ' }', ' function saveDraft() {', '  draft.saveDraftNow()', ' }', '}', '',
  ].join('\n'))
  await writeFile(path.join(dir, 'MainWindow.qml'), [
    'import QtQuick', 'Item {', ' function openConversationAtSeq(cid, seq) {', '  chatView.jumpToSeq(seq)', ' }', '}', '',
  ].join('\n'))
  await writeFile(path.join(dir, 'ChatView.qml'), 'import QtQuick\nItem {\n function jumpToSeq(seq) {\n  msgList.jumpToRow(seq)\n }\n}\n')
  const repo = createRepoWiki({ baseDir: root, projects: [{ id: 'demo', title: 'Demo', path: dir }] })
  const snapshot = await repo.analyze('demo')
  const rows = new Map()
  const getLines = async (id) => {
    if (!rows.has(id)) {
      const out = []
      for (let off = 1; ; off = out.at(-1)?.number + 1 || off + 1) {
        const page = await repo.getSource('demo', id, { offset: off, limit: 100 })
        if (!page?.lines?.length) break
        out.push(...page.lines)
        if (!page.hasMoreAfter || out.at(-1).number >= snapshot.files.find((f) => f.id === id)?.loc) break
      }
      rows.set(id, out)
    }
    return rows.get(id)
  }
  return { root, dir, repo, snapshot, getLines }
}

test('navigation index extracts QML signals, click handlers and Router routes into determinable paths', async (t) => {
  const { snapshot, getLines } = await setup(t)
  const nav = await buildNavigationIndex({ snapshot, getLines })
  const target = nav.findNodeForRange('MainWindow.qml', 3, 5)
  assert.equal(target.name, 'openConversationAtSeq')
  const events = nav.reachablePaths(target.id, 'in', (node) => node.kind === 'handler' && /activated/.test(node.name), 6)
  assert.ok(events.length > 0, 'click/activation handler must reach the conversation opener through App.navigate')
  assert.ok(events[0].some((step) => step.node.name === 'navigate'))
  const effects = nav.reachablePaths(target.id, 'out', (node) => node.name === 'jumpToSeq', 4)
  assert.ok(effects.length > 0, 'opener should reach the message jump target')
  assert.ok(nav.routes.has('route:message'))
  assert.ok(nav.edges.some((edge) => edge.to === 'route:message' && edge.kind === 'routes_to' && edge.fileId === 'App.qml'))
  assert.ok(nav.edges.some((edge) => edge.kind === 'connects' && edge.from.includes('NotificationPopup.qml') && edge.to.includes('App.qml#connect')))
  assert.deepEqual(nav.searchNodes('openConversationAtSeq').map((n) => n.name), ['openConversationAtSeq'])
  const unrelated = nav.findNodeForRange('App.qml', 11, 13)
  assert.equal(unrelated.name, 'saveDraft')
  assert.equal(nav.reachablePaths(unrelated.id, 'in', (node) => node.kind === 'handler', 4).length, 0)
})

test('translator exposes read-only neighbors and impact over the navigation index', async (t) => {
  const { root, dir, repo } = await setup(t)
  const library = { list: () => [{ id: 'demo', title: 'Demo', path: dir }], brief: () => '', profile: () => ({ preferences: [], terms: [] }), notes: () => [] }
  await writeFile(path.join(dir, 'agent.md'), '# 团队约定\n\n块外内容一个字都不要改。\n')
  const tr = createTranslator({ repo, ai: { search: async () => [] }, library, llm: { describe: () => ({ available: false }) }, semble: { describe: () => ({}), search: async () => [], related: async () => [] }, baseDir: root })
  const near = await tr.neighbors('demo', { file: 'App.qml', symbol: 'navigate' })
  assert.equal(near.node.name, 'navigate')
  assert.ok(near.neighbors.some((n) => n.name === 'openConversationAtSeq' && n.direction === 'downstream'))
  assert.ok(near.neighbors.some((n) => n.direction === 'upstream' && /activated/.test(n.name)))
  const original = '# 团队约定\n\n块外内容一个字都不要改。\n'
  assert.equal(await readFile(path.join(dir, 'agent.md'), 'utf8'), original, 'read-only map queries must not write the reminder')
  await assert.rejects(readFile(path.join(dir, 'project.md'), 'utf8'), 'no reminder before a manual build succeeds')
  await installMapReminder({ projectRoot: dir, projectId: 'demo', title: 'Demo', revision: 'rev1', nodes: 10, edges: 12 })
  let agent = await readFile(path.join(dir, 'agent.md'), 'utf8')
  assert.ok(agent.startsWith(original))
  assert.match(agent, /MINGBAI-MAP:BEGIN[\s\S]*workspace_wiki_locate[\s\S]*MINGBAI-MAP:END/)
  assert.match(await readFile(path.join(dir, 'project.md'), 'utf8'), /本项目有「明白」代码地图/)
  assert.equal(await readFile(path.join(dir, 'agent.md.mingbai-before-map.bak'), 'utf8'), original)
  await installMapReminder({ projectRoot: dir, projectId: 'demo', title: 'Demo', revision: 'rev2', nodes: 10, edges: 12 })
  agent = await readFile(path.join(dir, 'agent.md'), 'utf8')
  assert.equal((agent.match(/MINGBAI-MAP:BEGIN/g) || []).length, 1)
  assert.ok(agent.startsWith(original))
  const change = await tr.impact('demo', { files: ['ChatView.qml'] })
  assert.ok(change.upstream.some((n) => n.name === 'openConversationAtSeq' || n.name === 'jumpToSeq'))
  assert.ok(Array.isArray(change.tests))
})

test('agent can call read-only map tools for nodes, neighbors and impact', async (t) => {
  const { root, dir, repo } = await setup(t)
  const library = { list: () => [{ id: 'demo', title: 'Demo', path: dir }], brief: () => '', profile: () => ({ preferences: [], terms: [] }), notes: () => [] }
  const tr = createTranslator({ repo, ai: { search: async () => [] }, library, llm: { describe: () => ({ available: false }) }, semble: { describe: () => ({}), search: async () => [], related: async () => [] }, baseDir: root })
  const tools = []
  registerAiTools({ inject(_names, cb) { cb({ tools: { register(def) { tools.push(def); return () => {} } } }) }, effect() {} }, { search: async () => [], read: async () => ({}) }, ['demo'], tr)
  assert.deepEqual(tools.map((tool) => tool.name), ['workspace_wiki_projects', 'workspace_wiki_search', 'workspace_wiki_read', 'workspace_wiki_locate', 'workspace_wiki_search_nodes', 'workspace_wiki_neighbors', 'workspace_wiki_resources', 'workspace_wiki_contracts', 'workspace_wiki_search_code', 'workspace_wiki_related', 'workspace_wiki_semantic_stats', 'workspace_wiki_region', 'workspace_wiki_verify_change', 'workspace_wiki_change_feedback', 'workspace_wiki_impact'])
  const found = JSON.parse((await tools.find((tool) => tool.name === 'workspace_wiki_search_nodes').execute({ query: 'openConversationAtSeq' })).text)
  assert.ok(found.nodes.some((node) => node.name === 'openConversationAtSeq'))
  const near = JSON.parse((await tools.find((tool) => tool.name === 'workspace_wiki_neighbors').execute({ file: 'App.qml', symbol: 'navigate' })).text)
  assert.ok(near.neighbors.some((node) => node.name === 'openConversationAtSeq'))
  const changed = JSON.parse((await tools.find((tool) => tool.name === 'workspace_wiki_impact').execute({ files: ['ChatView.qml'] })).text)
  assert.ok(changed.upstream.some((node) => node.name === 'openConversationAtSeq'))
  // The running Agent is inside a project subfolder: projectId can be omitted.
  const bound = []
  const liveCtx = { inject(_names, cb) { cb({ tools: { register(def) { bound.push(def); return () => {} } } }) }, effect() {}, agents: { currentInitiator: () => ({ session: { id: 's1' } }) }, workingDirectory: { get: () => path.join(dir, 'nested', 'folder') } }
  registerAiTools(liveCtx, { search: async () => [], read: async () => ({}) }, ['other', 'demo'], tr, library)
  const autoFound = JSON.parse((await bound.find((tool) => tool.name === 'workspace_wiki_search_nodes').execute({ query: 'openConversationAtSeq' })).text)
  assert.equal(autoFound.projectId, 'demo')
})

test('translator tools prefer the persisted SQLite deep map when present', async (t) => {
  const { root, dir, repo, snapshot, getLines } = await setup(t)
  const mapDir = path.join(root, 'maps'); await mkdir(mapDir, { recursive: true })
  const built = await buildSyntaxMap({ snapshot, getLines, dbPath: path.join(mapDir, 'demo.sqlite') })
  assert.equal(built.stats.qml.files, 4)
  const library = { list: () => [{ id: 'demo', title: 'Demo', path: dir }], brief: () => '', profile: () => ({ preferences: [], terms: [] }), notes: () => [] }
  const tr = createTranslator({ repo, ai: { search: async () => [] }, library, llm: { describe: () => ({ available: false }) }, semble: { describe: () => ({}), search: async () => [], related: async () => [] }, baseDir: root, mapDir })
  assert.ok((await tr.searchNodes('demo', 'openConversationAtSeq'))[0].id.startsWith('qml:'))
  const near = await tr.neighbors('demo', { file: 'App.qml', symbol: 'navigate' })
  assert.equal(near.source, 'deep-map-sqlite')
  assert.ok(near.neighbors.some((n) => n.name === 'openConversationAtSeq' && n.direction === 'downstream'))
  const down = await tr.neighbors('demo', { file: 'App.qml', symbol: 'navigate', direction: 'downstream' })
  assert.ok(down.neighbors.length > 0 && down.neighbors.every((n) => n.direction === 'downstream'), 'downstream must not leak upstream callers')
  const up = await tr.neighbors('demo', { file: 'App.qml', symbol: 'navigate', direction: 'upstream' })
  assert.ok(up.neighbors.length > 0 && up.neighbors.every((n) => n.direction === 'upstream'), 'upstream must not leak downstream callees')
  assert.ok(up.neighbors.some((n) => /activated|connect/.test(n.name)), 'SQLite graph retains the signal connection into navigate')
  const changed = await tr.impact('demo', { files: ['ChatView.qml'] })
  assert.equal(changed.source, 'deep-map-sqlite')
  assert.ok(changed.upstream.some((n) => n.name === 'openConversationAtSeq'))
  const route = deepNavigationInfo(path.join(mapDir, 'demo.sqlite'), 'MainWindow.qml', 3, 5)
  assert.equal(route.nodeName, 'openConversationAtSeq')
  assert.equal(route.source, 'deep-map-sqlite')
  assert.equal(route.viaEvent, true)
  assert.equal(route.toEffect, true)
  assert.match(route.eventPath, /App\.qml:.*activated/)
  assert.match(route.effectPath, /jumpToSeq/)
})
