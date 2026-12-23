import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm, rename, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createRepoWiki, buildRepoSnapshot } from '../lib/repowiki.js'

async function projectFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-wiki-repo-'))
  await mkdir(path.join(root, 'demo', 'app'), { recursive: true })
  await writeFile(path.join(root, 'demo', 'README.md'), '# 演示项目\n\n用于 RepoWiki 测试。\n')
  await writeFile(path.join(root, 'demo', 'pyproject.toml'), '[project]\nname = "demo"\nversion = "0.1.0"\n')
  await writeFile(path.join(root, 'demo', 'app', '__init__.py'), '')
  await writeFile(path.join(root, 'demo', 'app', 'service.py'), [
    'def helper(value):',
    '    """Return a normalized value."""',
    '    return value.strip()',
    '',
    'def run(value):',
    '    return helper(value)',
    '',
  ].join('\n'))
  await writeFile(path.join(root, 'demo', 'app', 'main.py'), [
    'from app.service import run',
    '',
    'def main():',
    '    return run(" hello ")',
    '',
    'if __name__ == "__main__":',
    '    main()',
    '',
  ].join('\n'))
  await writeFile(path.join(root, 'demo', '.env'), 'SECRET_TOKEN=not-for-display\n')
  return root
}

async function diskListing(dir) {
  const result = []
  async function walk(current, rel) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const child = path.join(current, entry.name)
      const name = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) await walk(child, name)
      else if (entry.isFile()) result.push([name, (await readFile(child)).toString('base64')])
    }
  }
  await walk(dir, '')
  return result.sort((a, b) => a[0].localeCompare(b[0]))
}

test('RepoWiki analyzes a project in memory, produces graph/pages and leaves disk untouched', async (t) => {
  const root = await projectFixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const before = await diskListing(root)
  const wiki = createRepoWiki({ baseDir: root, projects: [{ id: 'demo', title: '演示项目', path: 'demo' }] })
  const snapshot = await wiki.analyze('demo')
  assert.equal(snapshot.project.id, 'demo')
  assert.equal(snapshot.project.title, '演示项目')
  assert.ok(snapshot.stats.modules >= 2)
  assert.ok(snapshot.stats.symbols >= 3)
  assert.ok(snapshot.graph.module.nodes.length >= 2)
  assert.ok(snapshot.graph.file.edges.some((e) => e.from && e.to))
  assert.ok(snapshot.modules.some((m) => m.id === 'app'))
  const app = snapshot.modules.find((m) => m.id === 'app')
  assert.ok(app.symbols.some((s) => s.name === 'run'))
  assert.ok(snapshot.flows.length >= 1, 'should detect an entry/call flow')
  assert.ok(snapshot.flows[0].steps.length >= 1)
  const symbolStep = snapshot.flows.flatMap((flow) => flow.steps).find((step) => step.symbolName === 'run')
  if (symbolStep) assert.equal(symbolStep.parentSymbolId, 'app/main.py#main@3')
  assert.equal(snapshot.coverage.analysis, 'static')
  assert.equal(snapshot.files.some((f) => f.id === '.env'), false)
  assert.equal(wiki.getState('demo').status, 'ready')
  assert.equal(wiki.getState('demo').stale, false)
  assert.deepEqual(await diskListing(root), before, 'analysis must not write cache or reports into the project')
})

test('RepoWiki source preview only exposes indexed files and selected lines', async (t) => {
  const root = await projectFixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const wiki = createRepoWiki({ baseDir: root, projects: [{ id: 'demo', title: '演示项目', path: 'demo' }] })
  await wiki.analyze('demo')
  const source = await wiki.getSource('demo', 'app/service.py', { line: 2 })
  assert.equal(source.fileId, 'app/service.py')
  assert.ok(source.lines.some((l) => l.number === 2 && l.text.includes('Return a normalized value')))
  assert.ok(source.lines.some((l) => l.number === 2 && l.text.includes('"""')))
  assert.equal(source.highlight, 2)
  assert.equal(await wiki.getSource('demo', '.env', {}), null)
  assert.equal(await wiki.getSource('demo', '../outside.txt', {}), null)
  assert.equal(await wiki.getSource('demo', '/etc/passwd', {}), null)
})

test('RepoWiki refuses a source file replaced by a symlink to an outside file after analysis', async (t) => {
  const root = await projectFixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(path.join(root, 'outside-secret.txt'), 'TOP SECRET OUTSIDE PROJECT\n')
  const wiki = createRepoWiki({ baseDir: root, projects: [{ id: 'demo', title: '演示项目', path: 'demo' }] })
  await wiki.analyze('demo')
  const target = path.join(root, 'demo', 'app', 'service.py')
  await rename(target, target + '.original')
  await symlink(path.join(root, 'outside-secret.txt'), target)
  assert.equal(await wiki.getSource('demo', 'app/service.py', { line: 1 }), null)
})

test('RepoWiki search finds modules, symbols and flows; refresh reflects a changed project', async (t) => {
  const root = await projectFixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const wiki = createRepoWiki({ baseDir: root, projects: [{ id: 'demo', title: '演示项目', path: 'demo' }] })
  await wiki.analyze('demo')
  const hits = wiki.search('helper')
  assert.ok(hits.some((r) => r.type === 'symbol' && r.title === 'helper'))
  assert.ok(hits.some((r) => r.type === 'flow' && r.snippet.includes('helper')))
  assert.ok(wiki.search('app').some((r) => r.type === 'module' && r.title === 'app'))
  const firstRevision = wiki.getState('demo').revision
  await writeFile(path.join(root, 'demo', 'app', 'extra.py'), 'def extra_symbol():\n    return 42\n')
  const second = await wiki.analyze('demo')
  assert.ok(wiki.getState('demo').revision > firstRevision)
  assert.ok(second.modules.some((m) => m.symbols.some((s) => s.name === 'extra_symbol')))
  assert.equal(wiki.getState('demo').stale, false)
  await writeFile(path.join(root, 'demo', 'app', 'new_file.py'), 'def new_file():\n    return 1\n')
  assert.equal(wiki.getState('demo').stale, true, 'a newly added source file must make the snapshot stale')
})

test('RepoWiki isolates missing projects and stop cancels pending state', async (t) => {
  const root = await projectFixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const wiki = createRepoWiki({ baseDir: root, projects: [{ id: 'missing', title: '缺失', path: 'no-such-project' }] })
  await assert.rejects(() => wiki.analyze('missing'), /不存在|无法/)
  assert.equal(wiki.getState('missing').status, 'error')
  assert.match(wiki.getState('missing').error, /不存在|无法/)
  wiki.stop()
})

test('buildRepoSnapshot handles empty analyzer output without inventing relationships', () => {
  const snapshot = buildRepoSnapshot({
    project: { id: 'empty', title: '空项目', root: '/tmp/empty' },
    result: {
      ir: {
        name: 'empty', generatedAt: '2026-01-01T00:00:00.000Z', stats: { modules: 0, files: 0, sourceFiles: 0, symbols: 0, loc: 0 },
        modules: [], files: [], symbols: [], routes: [], graph: { module: { nodes: [], edges: [], cycles: [] }, file: { nodes: [], edges: [], cycles: [] }, symbol: { nodes: [], edges: [], cycles: [] } },
        profileSummary: {}, warnings: [], truncated: false,
      },
      flows: [], profile: null, warnings: [],
    },
    revision: 1,
    analyzedAt: '2026-01-01T00:00:00.000Z',
  })
  assert.equal(snapshot.stats.modules, 0)
  assert.deepEqual(snapshot.graph.module.edges, [])
  assert.deepEqual(snapshot.flows, [])
  assert.ok(snapshot.warnings.some((w) => /没有可解析/.test(w)))
})
