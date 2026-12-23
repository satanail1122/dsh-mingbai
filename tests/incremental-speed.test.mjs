import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildProjectDeepMap, openMapDatabase } from '../lib/deep-map.js'

function fakeRepo(snapshot) {
  let analyzeCalls = 0
  return {
    getProject: () => ({ snapshot, status: 'ready', stale: true }),
    analyze: async () => { analyzeCalls += 1; throw new Error('repo.analyze should not be called on the fast path') },
    stats: () => ({ analyzeCalls }),
  }
}

test('buildProjectDeepMap reuses an existing snapshot: no repo.analyze, fresh file discovery', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-incr-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(path.join(dir, 'src'), { recursive: true })
  await writeFile(path.join(dir, 'src/a.ts'), 'export function alpha() { return 1 }\n')
  await writeFile(path.join(dir, 'src/b.ts'), 'export function beta() { return 2 }\n')
  const snapshot = { files: [{ id: 'src/a.ts', kind: 'source' }, { id: 'src/b.ts', kind: 'source' }], symbols: [], graph: {} }
  const repo = fakeRepo(snapshot)
  const dbPath = path.join(dir, '.maps/p.sqlite')
  const result = await buildProjectDeepMap({ repo, projectId: 'p', root: dir, dbPath })
  assert.equal(result.stats.fastPath, true)
  assert.equal(repo.stats().analyzeCalls, 0)
  assert.equal(result.stats.parsed, 2)
  assert.equal(result.stats.skipped, 0)
})

test('fast path picks up new files and prunes deleted files', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-incr2-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(path.join(dir, 'src'), { recursive: true })
  await writeFile(path.join(dir, 'src/a.ts'), 'export function alpha() { return 1 }\n')
  await writeFile(path.join(dir, 'src/b.ts'), 'export function beta() { return 2 }\n')
  const snapshot = { files: [{ id: 'src/a.ts', kind: 'source' }, { id: 'src/b.ts', kind: 'source' }], symbols: [], graph: {} }
  const repo = fakeRepo(snapshot)
  const dbPath = path.join(dir, '.maps/p.sqlite')
  await buildProjectDeepMap({ repo, projectId: 'p', root: dir, dbPath })

  await writeFile(path.join(dir, 'src/c.ts'), 'export function gamma() { return 3 }\n')
  await rm(path.join(dir, 'src/b.ts'))
  const second = await buildProjectDeepMap({ repo, projectId: 'p', root: dir, dbPath })
  assert.equal(second.stats.fastPath, true)
  assert.equal(second.stats.parsed, 1, 'only the new file is parsed')
  assert.equal(second.stats.skipped, 1, 'unchanged a.ts is skipped')
  assert.equal(second.stats.removedFiles, 1)

  const db = openMapDatabase(dbPath)
  try {
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM files WHERE file_id='src/b.ts'").get().n, 0)
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM nodes WHERE file_id='src/b.ts'").get().n, 0)
    assert.ok(db.prepare("SELECT id FROM nodes WHERE file_id='src/c.ts' AND name='gamma'").get())
  } finally { db.close() }
})

test('fast path keeps go.mod so Go cross-package calls stay bound', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-incr-go-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(path.join(dir, 'server/internal/cache'), { recursive: true })
  await mkdir(path.join(dir, 'server/internal/app'), { recursive: true })
  await writeFile(path.join(dir, 'server/go.mod'), 'module kylin-im\n\ngo 1.22\n')
  await writeFile(path.join(dir, 'server/internal/cache/cache.go'), 'package cache\n\nfunc Init() {}\n')
  await writeFile(path.join(dir, 'server/internal/app/app.go'), 'package app\n\nimport "kylin-im/internal/cache"\n\nfunc Run() { cache.Init() }\n')
  // Snapshot exists (RepoWiki already analyzed the project) → fast path is used.
  const snapshot = { files: [{ id: 'server/go.mod', kind: 'config' }, { id: 'server/internal/cache/cache.go', kind: 'source' }, { id: 'server/internal/app/app.go', kind: 'source' }], symbols: [], graph: {} }
  const repo = fakeRepo(snapshot)
  const dbPath = path.join(dir, '.maps/p.sqlite')
  const result = await buildProjectDeepMap({ repo, projectId: 'p', root: dir, dbPath })
  assert.equal(result.stats.fastPath, true)
  const db = openMapDatabase(dbPath)
  try {
    const edge = db.prepare("SELECT e.kind,e.confidence,e.to_id,n.file_id AS target FROM edges e JOIN nodes n ON n.id=e.to_id WHERE e.file_id='server/internal/app/app.go' AND e.callee='Init'").get()
    assert.ok(edge, 'cache.Init() should be bound to the cache.Init declaration')
    assert.equal(edge.target, 'server/internal/cache/cache.go')
    assert.equal(edge.kind, 'calls')
    assert.equal(edge.confidence, 'resolved')
    const gap = db.prepare("SELECT COUNT(*) AS n FROM gaps WHERE file_id='server/internal/app/app.go' AND detail LIKE 'Init @%'").get()
    assert.equal(gap.n, 0, 'a resolved Go import call must not stay listed as a gap')
  } finally { db.close() }
})
