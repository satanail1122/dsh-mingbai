import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRepoWiki } from '../lib/repowiki.js'
import { installMapReminder, removeMapReminder, stripMapReminder } from '../lib/map-reminder.js'

async function setup(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mingbai-stale-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'src'), { recursive: true })
  await mkdir(path.join(root, 'vendor', 'lib'), { recursive: true })
  await mkdir(path.join(root, 'shots'), { recursive: true })
  await writeFile(path.join(root, 'src', 'app.ts'), 'export function run() { return 1 }\n')
  await writeFile(path.join(root, 'vendor', 'lib', 'dep.go'), 'package dep\n')
  await writeFile(path.join(root, 'shots', 'pic.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  await writeFile(path.join(root, 'src', 'trace.log'), 'noise\n')
  // An instruction file the user already wrote before 明白 ever touched the project.
  await writeFile(path.join(root, 'agent.md'), '# 我的约定\n\n改完要跑测试。\n')
  const repo = createRepoWiki({ baseDir: root, projects: [{ id: 'demo', path: '', title: 'Demo' }] })
  await repo.analyze('demo')
  return { root, repo }
}

test('明白-managed reminder files and non-source artifacts never look like a source change', async (t) => {
  const { root, repo } = await setup(t)
  assert.equal(repo.getState('demo').stale, false, 'fresh analysis is not stale')

  // 1) Building the map writes the managed reminder block into the project root.
  await installMapReminder({ projectRoot: root, projectId: 'demo', title: 'Demo', revision: 'map-1', nodes: 3, edges: 4 })
  assert.equal(repo.getState('demo').stale, false, 'writing our own reminder block must not report 源码有更新')

  // 2) Rebuilding the map moves the block's timestamp/version, still not a source change.
  await new Promise((resolve) => setTimeout(resolve, 1100))
  await installMapReminder({ projectRoot: root, projectId: 'demo', title: 'Demo', revision: 'map-2', nodes: 4, edges: 9 })
  assert.equal(repo.getState('demo').stale, false, 'a map rebuild must not report 源码有更新')

  // 3) Vendored code, images, logs and backups sit outside the analyzed scope.
  await writeFile(path.join(root, 'vendor', 'lib', 'dep.go'), 'package dep // bumped\n')
  await writeFile(path.join(root, 'shots', 'pic.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))
  await writeFile(path.join(root, 'src', 'trace.log'), 'noise noise\n')
  await writeFile(path.join(root, 'src', 'app.ts.bak'), 'old copy\n')
  assert.equal(repo.getState('demo').stale, false, 'artifacts the analyzer skips must not mark the project stale')

  // 4) A real source edit still marks it stale.
  await writeFile(path.join(root, 'src', 'app.ts'), 'export function run() { return 2 }\n')
  assert.equal(repo.getState('demo').stale, true, 'real source changes must still be detected')

  // 5) Re-baselining (what a map build does) clears it again.
  assert.equal(repo.refreshTree('demo'), true)
  assert.equal(repo.getState('demo').stale, false)
})

test('fingerprints track source and hand-written conventions, not vendor or binaries', async (t) => {
  const { root, repo } = await setup(t)
  await installMapReminder({ projectRoot: root, projectId: 'demo', title: 'Demo', revision: 'map-1', nodes: 3, edges: 4 })
  const keys = Object.keys(repo.fingerprints('demo'))
  assert.ok(keys.includes('src/app.ts'), 'source files are tracked')
  assert.ok(keys.includes('agent.md'), 'the user instruction file stays tracked')
  assert.ok(!keys.some((k) => k.startsWith('vendor/')), 'vendored dependencies are not tracked')
  assert.ok(!keys.includes('shots/pic.png'), 'images are not tracked')
  assert.ok(!keys.includes('src/trace.log'), 'logs are not tracked')
  assert.ok(!keys.includes('AGENTS.md'), 'a file holding only the 明白 block is not tracked')
  assert.equal(stripMapReminder(await readFile(path.join(root, 'AGENTS.md'), 'utf8')), '')

  // Editing the user's own conventions is a real change; only our block is invisible.
  await writeFile(path.join(root, 'agent.md'), '# 我的约定\n\n改完要跑测试。导出文件名必须带日期。\n')
  assert.equal(repo.getState('demo').stale, true, 'hand-edited conventions must count as a change')
})

test('change detection exposes a fingerprint version for silent re-baselining', async (t) => {
  const { repo } = await setup(t)
  assert.equal(typeof repo.fingerprintVersion(), 'number')
  assert.ok(repo.fingerprintVersion() >= 2, 'the narrow fingerprint scope is version 2')
})

test('removeMapReminder deletes files created solely for the block and cleans backups while preserving user content', async (t) => {
  const { root } = await setup(t)
  await installMapReminder({ projectRoot: root, projectId: 'demo', title: 'Demo', revision: 'map-1', nodes: 3, edges: 4 })
  // AGENTS.md was created solely by Mingbai; agent.md had user text.
  assert.equal(stripMapReminder(await readFile(path.join(root, 'AGENTS.md'), 'utf8')), '')
  await removeMapReminder({ projectRoot: root })
  await assert.rejects(() => readFile(path.join(root, 'AGENTS.md'), 'utf8'), 'empty AGENTS.md should be unlinked')
  await assert.rejects(() => readFile(path.join(root, 'AGENTS.md.mingbai-before-map.bak'), 'utf8'), 'backup should be cleaned up')
  const kept = await readFile(path.join(root, 'agent.md'), 'utf8')
  assert.match(kept, /改完要跑测试/)
  assert.doesNotMatch(kept, /MINGBAI-MAP:BEGIN/)
  await assert.rejects(() => readFile(path.join(root, 'agent.md.mingbai-before-map.bak'), 'utf8'), 'agent.md backup should also be cleaned up')
})
