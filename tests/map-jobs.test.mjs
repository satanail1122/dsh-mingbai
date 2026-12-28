import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, readFile, utimes } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import { createMapJobs } from '../lib/map-jobs.js'
import { createMapRoute } from '../lib/api.js'
import { openMapDatabase } from '../lib/deep-map.js'

const QML = 'Item {\n signal activated()\n}\n'

async function setup(t, options = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-map-jobs-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(path.join(dir, 'src'), { recursive: true })
  await writeFile(path.join(dir, 'src/a.ts'), 'function helper() { return 1 }\nexport function run() { return helper() }\n')
  await writeFile(path.join(dir, 'Popup.qml'), QML)
  const snapshot = { files: [{ id: 'src/a.ts', kind: 'source' }, { id: 'Popup.qml', kind: 'source', loc: 3 }] }
  const repo = options.repo || { analyze: async () => snapshot, getSource: async () => { throw new Error('should read the file directly') } }
  const projects = [{ id: 'demo', title: '演示项目', path: dir }]
  const library = { list: () => projects }
  const mapDir = path.join(dir, '.maps')
  return { dir, mapDir, repo, library, projects, snapshot }
}

function waitFor(condition, { timeout = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = async () => {
      try {
        const value = await condition()
        if (value) return resolve(value)
        if (Date.now() - started > timeout) return reject(new Error('timed out waiting for job state'))
        setTimeout(tick, 15)
      } catch (error) { reject(error) }
    }
    void tick()
  })
}

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

test('manual map job reports progress, persists status and only then writes the reminder', async (t) => {
  const { dir, mapDir, repo, library } = await setup(t)
  const jobs = createMapJobs({ repo, library, mapDir })
  const initial = await jobs.status({ projectId: 'demo' })
  assert.equal(initial.job, null)
  assert.equal(initial.map.exists, false)

  const started = await jobs.start('demo')
  assert.ok(['queued', 'running'].includes(started.status))
  const finished = await waitFor(async () => {
    const result = await jobs.status({ projectId: 'demo' })
    return ['ready', 'failed'].includes(result.job?.status) ? result : null
  })
  assert.equal(finished.job.status, 'ready', finished.job.error)
  assert.equal(finished.job.result.supported, 1, 'supported counts Tree-sitter files; QML is reported separately')
  assert.equal(finished.job.result.parsed, 1, 'one syntax file parsed; QML comes from the adapter')
  assert.ok(finished.job.result.nodes >= 3)
  assert.ok(finished.job.result.edges >= 1)
  assert.equal(finished.job.result.bindings.resolved, 1)
  assert.equal(finished.map.exists, true)
  assert.equal(finished.map.files.ok, 2)
  assert.equal(finished.map.nodes, finished.job.result.nodes)
  assert.equal(finished.map.stale.count, 0)
  assert.equal(finished.job.result.qml.files, 1)

  const agentsMd = await readFile(path.join(dir, 'AGENTS.md'), 'utf8')
  assert.match(agentsMd, /MINGBAI-MAP:BEGIN[\s\S]*workspace_wiki_locate[\s\S]*MINGBAI-MAP:END/)
  assert.match(agentsMd, /演示项目/)
  await assert.rejects(() => readFile(path.join(dir, 'agent.md'), 'utf8'), 'does not create extra agent.md when absent')
  await assert.rejects(() => readFile(path.join(dir, 'project.md'), 'utf8'), 'does not create extra project.md when absent')

  const db = openMapDatabase(path.join(mapDir, 'demo.sqlite'))
  try {
    const row = db.prepare("SELECT status,stats_json FROM build_jobs WHERE id=?").get(finished.job.id)
    assert.equal(row.status, 'ready')
    assert.equal(JSON.parse(row.stats_json).nodes, finished.job.result.nodes)
    assert.ok(db.prepare('SELECT COUNT(*) AS n FROM build_steps WHERE job_id=?').get(finished.job.id).n >= 2)
  } finally { db.close() }

  const remembered = createMapJobs({ repo, library, mapDir })
  const afterReload = await remembered.status({ projectId: 'demo' })
  assert.equal(afterReload.job.id, finished.job.id, 'last job is reloaded from SQLite after a plugin restart')
  assert.equal(afterReload.job.status, 'ready')
  assert.equal(afterReload.job.result.nodes, finished.job.result.nodes)
  assert.equal(afterReload.map.exists, true)
})

test('map jobs reject a concurrent start, support cancel, and detect files changed after the build', async (t) => {
  const gate = deferred()
  let calls = 0
  const { dir, mapDir, snapshot } = await setup(t)
  const snapshotRepo = { analyze: async () => { calls += 1; await gate.promise; return snapshot }, getSource: async () => { throw new Error('direct') } }
  const library = { list: () => [{ id: 'demo', title: '演示项目', path: dir }] }
  const jobs = createMapJobs({ repo: snapshotRepo, library, mapDir })
  const first = await jobs.start('demo')
  await assert.rejects(() => jobs.start('demo'), (error) => error.code === 'EEXIST')
  assert.equal((await jobs.status({ projectId: 'demo' })).job.id, first.id)
  assert.equal(jobs.cancel(first.id), true)
  assert.equal((await jobs.status({ jobId: first.id })).job.status, 'cancelled')
  gate.resolve()
  await waitFor(async () => (await jobs.status({ jobId: first.id })).job.status === 'cancelled' && calls === 1)
  await new Promise((resolve) => setTimeout(resolve, 30))

  const second = await jobs.start('demo')
  const ready = await waitFor(async () => {
    const result = await jobs.status({ projectId: 'demo' })
    return result.job?.id === second.id && result.job.status === 'ready' ? result : null
  })
  assert.equal(ready.job.status, 'ready')

  const later = new Date(Date.now() + 5000)
  await utimes(path.join(dir, 'src/a.ts'), later, later)
  const stale = await jobs.summary('demo')
  assert.equal(stale.stale.count, 1)
  assert.deepEqual(stale.stale.files, ['src/a.ts'])
})

test('a failed manual build is recorded and leaves the previous map untouched', async (t) => {
  const { dir, mapDir, library } = await setup(t)
  const good = { analyze: async () => ({ files: [{ id: 'src/a.ts', kind: 'source' }] }), getSource: async () => { throw new Error('direct') } }
  const jobs = createMapJobs({ repo: good, library, mapDir })
  await jobs.start('demo')
  await waitFor(async () => (await jobs.status({ projectId: 'demo' })).job.status === 'ready')
  const before = await jobs.status({ projectId: 'demo' })

  const bad = createMapJobs({ repo: { analyze: async () => { throw new Error('磁盘暂时读不到') } }, library, mapDir })
  const failedJob = await bad.start('demo')
  const failed = await waitFor(async () => {
    const result = await bad.status({ projectId: 'demo' })
    return result.job?.id === failedJob.id && result.job.status === 'failed' ? result : null
  })
  assert.match(failed.job.error, /磁盘暂时读不到/)
  assert.equal(failed.map.exists, true, 'the previously built map is still readable')
  assert.equal(failed.map.nodes, before.map.nodes)
})

test('a stale running job left by a restart is reported as interrupted, not forever running', async (t) => {
  const { mapDir, repo, library } = await setup(t)
  const jobs = createMapJobs({ repo, library, mapDir })
  await jobs.start('demo')
  await waitFor(async () => (await jobs.status({ projectId: 'demo' })).job.status === 'ready')
  const db = openMapDatabase(path.join(mapDir, 'demo.sqlite'))
  db.prepare("INSERT INTO build_jobs(id,project_id,status,phase,started_at) VALUES('map-crashed','demo','running','parsing',?)").run(new Date().toISOString())
  db.close()
  const reloaded = createMapJobs({ repo, library, mapDir })
  const status = await reloaded.status({ projectId: 'demo' })
  assert.equal(status.job.id, 'map-crashed')
  assert.equal(status.job.status, 'failed')
  assert.match(status.job.error, /重启中断/)
})

test('relative configured project paths resolve against baseDir for building and stale checks', async (t) => {
  const { dir, mapDir, repo } = await setup(t)
  const library = { list: () => [{ id: 'demo', title: '演示项目', path: '.' }] }
  const jobs = createMapJobs({ repo, library, mapDir, baseDir: dir })
  await jobs.start('demo')
  const ready = await waitFor(async () => {
    const result = await jobs.status({ projectId: 'demo' })
    return result.job?.status === 'ready' ? result : null
  })
  assert.equal(ready.map.files.ok, 2)
  assert.equal(ready.map.stale.count, 0, 'relative paths must not make every file look stale')
})

function invoke(route) {
  return async (method, body) => {
    const payload = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
    const req = Readable.from(payload)
    req.method = method
    let status, headers, output = ''
    const res = {
      writableEnded: false,
      writeHead(code, values) { status = code; headers = values },
      end(bytes) { this.writableEnded = true; output = bytes ? Buffer.from(bytes).toString('utf8') : '' },
    }
    await route(req, res)
    let parsed = null
    try { parsed = output ? JSON.parse(output) : null } catch {}
    return { status, headers, body: parsed }
  }
}

test('map route validates the method and body and exposes status, start, summary and cancel', async (t) => {
  const gate = deferred()
  const { dir, mapDir, library } = await setup(t)
  const repo = { analyze: async () => { await gate.promise; return { files: [{ id: 'src/a.ts', kind: 'source' }] } }, getSource: async () => { throw new Error('direct') } }
  const jobs = createMapJobs({ repo, library, mapDir })
  const call = invoke(createMapRoute({ jobs }))
  assert.equal((await call('GET')).status, 405)
  assert.equal((await call('POST', 'not json')).status, 400)
  assert.equal((await call('POST', {})).status, 400)
  assert.equal((await call('POST', { action: 'status' })).status, 400)
  assert.equal((await call('POST', { action: 'unknown', projectId: 'demo' })).status, 400)
  assert.equal((await call('POST', { action: 'status', projectId: 'nope' })).status, 404)
  assert.equal((await call('POST', { action: 'start', projectId: 'nope' })).status, 404)
  assert.equal((await call('POST', 'x'.repeat(70000))).status, 413)

  const empty = await call('POST', { action: 'status', projectId: 'demo' })
  assert.equal(empty.status, 200)
  assert.equal(empty.body.job, null)
  assert.equal(empty.body.map.exists, false)
  assert.equal(empty.headers['cache-control'], 'no-store')

  const started = await call('POST', { action: 'start', projectId: 'demo' })
  assert.equal(started.status, 202)
  assert.ok(started.body.job.id)
  assert.equal((await call('POST', { action: 'start', projectId: 'demo' })).status, 409)
  const running = await call('POST', { action: 'status', projectId: 'demo' })
  assert.equal(running.status, 200)
  assert.ok(['queued', 'running'].includes(running.body.job.status))

  const cancelled = await call('POST', { action: 'cancel', jobId: started.body.job.id })
  assert.equal(cancelled.status, 200)
  assert.equal(cancelled.body.cancelled, true)
  gate.resolve()
  await waitFor(async () => (await jobs.status({ jobId: started.body.job.id })).job.status === 'cancelled')
  await new Promise((resolve) => setTimeout(resolve, 30))

  const restarted = await jobs.start('demo')
  await waitFor(async () => (await jobs.status({ projectId: 'demo' })).job.status === 'ready')
  const summary = await call('POST', { action: 'summary', projectId: 'demo' })
  assert.equal(summary.status, 200)
  assert.equal(summary.body.map.exists, true)
  assert.ok(summary.body.map.nodes >= 1)

  const byJob = await call('POST', { action: 'status', jobId: restarted.id })
  assert.equal(byJob.status, 200)
  assert.equal(byJob.body.job.id, restarted.id)
  assert.equal(byJob.body.map, null)
  const byProject = await call('POST', { action: 'status', projectId: 'demo' })
  assert.equal(byProject.body.job.id, restarted.id)
  assert.equal(byProject.body.map.exists, true)
})

test('stop() cancels every active build (plugin disable)', async (t) => {
  const { dir, mapDir, library, snapshot } = await setup(t)
  const gate = deferred()
  const repo = { analyze: async () => { await gate.promise; return snapshot }, getSource: async () => { throw new Error('direct') } }
  const jobs = createMapJobs({ repo, library, mapDir, reminder: false, baseDir: dir })
  const job = await jobs.start('demo')
  assert.ok(['queued', 'running'].includes(job.status))
  jobs.stop()
  const after = await jobs.status({ jobId: job.id })
  assert.equal(after.job.status, 'cancelled')
  gate.resolve()
})
