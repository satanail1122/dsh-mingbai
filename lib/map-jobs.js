import path from 'node:path'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { buildProjectDeepMap, openMapDatabase } from './deep-map.js'
import { installMapReminder } from './map-reminder.js'

const ACTIVE = new Set(['queued', 'running'])
const JOB_COLUMNS = 'id,project_id,status,phase,done,total,error,started_at,finished_at,stats_json'

function parseStats(text) {
  try { const value = JSON.parse(text || '{}'); return value && typeof value === 'object' ? value : {} } catch { return {} }
}

function fromRow(row) {
  return {
    id: row.id, projectId: row.project_id, status: row.status, phase: row.phase,
    done: Number(row.done) || 0, total: Number(row.total) || 0, error: row.error || '',
    startedAt: row.started_at || '', finishedAt: row.finished_at || '', result: parseStats(row.stats_json),
  }
}

function jobError(message, code) { const error = new Error(message); error.code = code; return error }

/** Read-only summary of a persisted deep map. Never creates or mutates the database. */
export function mapSummary(dbPath) {
  if (!existsSync(dbPath)) return { exists: false }
  let db
  try {
    db = new DatabaseSync(dbPath, { readOnly: true })
    const meta = Object.fromEntries(db.prepare('SELECT key,value FROM meta').all().map((row) => [row.key, row.value]))
    const fileRows = db.prepare('SELECT status, COUNT(*) AS n FROM files GROUP BY status').all()
    const files = { total: 0, ok: 0, failed: 0 }
    for (const row of fileRows) { files.total += row.n; if (row.status === 'ok') files.ok = row.n; else if (row.status === 'failed') files.failed = row.n }
    const gaps = db.prepare('SELECT kind, COUNT(*) AS n FROM gaps GROUP BY kind ORDER BY n DESC').all().map((row) => ({ kind: row.kind, count: row.n }))
    const last = db.prepare("SELECT id,finished_at FROM build_jobs WHERE status='ready' ORDER BY finished_at DESC LIMIT 1").get()
    return {
      exists: true,
      builtAt: meta.updatedAt || last?.finished_at || '',
      builtJobId: last?.id || '',
      schemaVersion: Number(meta.schemaVersion || 0),
      files,
      nodes: db.prepare('SELECT COUNT(*) AS n FROM nodes').get().n,
      edges: db.prepare('SELECT COUNT(*) AS n FROM edges').get().n,
      gaps: { total: gaps.reduce((sum, gap) => sum + gap.count, 0), byKind: gaps.slice(0, 12) },
    }
  } catch (error) {
    return { exists: true, error: String(error?.message || error) }
  } finally { try { db?.close() } catch {} }
}

/** Adds a conservative stale hint: files on disk newer than the build time. */
export async function mapSummaryWithStale(dbPath, projectRoot) {
  const summary = mapSummary(dbPath)
  if (!summary.exists || summary.error || !summary.builtAt || !projectRoot) return summary
  const builtMs = Date.parse(summary.builtAt)
  if (!Number.isFinite(builtMs)) return summary
  let ids = []
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true })
    ids = db.prepare("SELECT file_id FROM files WHERE status='ok'").all().map((row) => row.file_id)
    db.close()
  } catch { return summary }
  const root = path.resolve(projectRoot)
  const changed = []
  for (const id of ids) {
    const target = path.resolve(root, id)
    if (target !== root && !target.startsWith(root + path.sep)) continue
    try {
      const stat = await fs.stat(target)
      if (stat.mtimeMs > builtMs) changed.push(id)
    } catch { changed.push(id) }
  }
  changed.sort()
  return { ...summary, stale: { count: changed.length, files: changed.slice(0, 20) } }
}

/**
 * Small single-process registry for explicit manual builds. No timers and no
 * auto-start: a build begins only when start(projectId) is called. Job state is
 * mirrored into the map database so a reload can still report the last build.
 */
export function createMapJobs({ repo, library, mapDir, reminder = true, baseDir = process.cwd() }) {
  const rootOf = (project) => path.resolve(baseDir, project.path)
  const jobs = new Map(); const controllers = new Map(); const tasks = new Map()
  const dbPath = (id) => path.join(mapDir, `${id}.sqlite`)

  function persist(job) {
    try {
      const db = openMapDatabase(dbPath(job.projectId))
      db.prepare(`INSERT INTO build_jobs(${JOB_COLUMNS}) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,phase=excluded.phase,done=excluded.done,total=excluded.total,error=excluded.error,started_at=excluded.started_at,finished_at=excluded.finished_at,stats_json=excluded.stats_json`)
        .run(job.id, job.projectId, job.status, job.phase, job.done, job.total, job.error, job.startedAt, job.finishedAt, JSON.stringify(job.result || {}))
      db.prepare('INSERT INTO build_steps(job_id,name,status,detail) VALUES(?,?,?,?) ON CONFLICT(job_id,name) DO UPDATE SET status=excluded.status,detail=excluded.detail').run(job.id, job.phase, job.status, `${job.done}/${job.total}${job.error ? ` ${job.error}` : ''}`)
      db.close()
    } catch {}
  }
  function update(job, patch) { Object.assign(job, patch); persist(job) }

  function readStored(query) {
    if (!existsSync(mapDir)) return null
    let db
    try {
      let candidates = []
      if (query.projectId) candidates = [path.join(mapDir, `${query.projectId}.sqlite`)]
      else if (query.jobId) candidates = readdirSync(mapDir).filter((name) => name.endsWith('.sqlite')).map((name) => path.join(mapDir, name))
      for (const file of candidates) {
        if (!existsSync(file)) continue
        db = new DatabaseSync(file, { readOnly: true })
        const row = query.jobId
          ? db.prepare(`SELECT ${JOB_COLUMNS} FROM build_jobs WHERE id=?`).get(query.jobId)
          : db.prepare(`SELECT ${JOB_COLUMNS} FROM build_jobs WHERE project_id=? ORDER BY started_at DESC LIMIT 1`).get(query.projectId)
        if (!row) { db.close(); db = null; continue }
      const stored = fromRow(row)
        if (ACTIVE.has(stored.status) && !jobs.has(stored.id)) {
          stored.status = 'failed'; stored.phase = 'error'; stored.error = '上次建图任务因插件重启中断，请重新开始'; stored.finishedAt = new Date().toISOString()
          try {
            db.close(); db = null
            const writable = new DatabaseSync(file)
            try {
              writable.prepare('UPDATE build_jobs SET status=?,phase=?,error=?,finished_at=? WHERE id=?').run(stored.status, stored.phase, stored.error, stored.finishedAt, stored.id)
              writable.prepare('INSERT INTO build_steps(job_id,name,status,detail) VALUES(?,?,?,?) ON CONFLICT(job_id,name) DO UPDATE SET status=excluded.status,detail=excluded.detail').run(stored.id, stored.phase, stored.status, stored.error)
            } finally { writable.close() }
          } catch {}
        }
        return stored
      }
      return null
    } catch { return null } finally { try { db?.close() } catch {} }
  }

  async function summary(projectId) {
    const project = library.list().find((item) => item.id === projectId)
    if (!project) throw jobError('项目不存在或没有本机路径', 'ENOPROJECT')
    return mapSummaryWithStale(dbPath(projectId), rootOf(project))
  }

  /** Query by jobId, or by projectId (latest job), or the most recent job overall. */
  async function status(query = {}) {
    const { jobId, projectId } = typeof query === 'string' ? { jobId: query } : (query || {})
    let job = jobId ? jobs.get(jobId) : (projectId ? [...jobs.values()].reverse().find((item) => item.projectId === projectId) : [...jobs.values()].at(-1))
    if (!job) job = readStored({ jobId, projectId: projectId || undefined })
    const map = projectId ? await summary(projectId) : null
    return { job: job ? { ...job } : null, map }
  }

  async function start(projectId) {
    if ([...jobs.values()].some((item) => item.projectId === projectId && ACTIVE.has(item.status))) throw jobError('这个项目已有建图任务在运行', 'EEXIST')
    const project = library.list().find((item) => item.id === projectId)
    if (!project?.path) throw jobError('项目不存在或没有本机路径', 'ENOPROJECT')
    const id = `map-${randomUUID().slice(0, 8)}`
    const job = { id, projectId, status: 'queued', phase: 'queued', done: 0, total: 0, error: '', startedAt: new Date().toISOString(), finishedAt: '', result: {} }
    jobs.set(id, job); const controller = new AbortController(); controllers.set(id, controller); persist(job)
    const task = (async () => {
      try {
        await fs.mkdir(mapDir, { recursive: true })
        let lastPersistAt = 0
        let lastPersistDone = -1
        let lastPersistPhase = ''
        const result = await buildProjectDeepMap({
          repo, projectId, root: rootOf(project), dbPath: dbPath(projectId),
          onProgress: (progress) => {
            if (controller.signal.aborted) throw new Error('已取消')
            const phase = progress.phase || 'parsing'
            const done = progress.done || 0
            const total = progress.total || 0
            Object.assign(job, { status: 'running', phase, done, total })
            const now = Date.now()
            if (phase !== lastPersistPhase || done === total || done - lastPersistDone >= 25 || now - lastPersistAt >= 400) {
              lastPersistAt = now
              lastPersistDone = done
              lastPersistPhase = phase
              persist(job)
            }
          },
        })
        if (controller.signal.aborted) return
        if (reminder) {
          try {
            await installMapReminder({ projectRoot: rootOf(project), projectId, title: project.title || '', revision: job.id, generatedAt: new Date().toLocaleString('zh-CN'), nodes: result.stats.nodes, edges: result.stats.edges || 0 })
          } catch {}
        }
        // Writing the reminder block changes files inside the project. Re-take the
        // change baseline so building a map never shows up as "源码有更新".
        try { repo?.refreshTree?.(projectId) } catch {}
        if (controller.signal.aborted) return
        update(job, { status: 'ready', phase: 'done', done: job.total, result: result.stats, finishedAt: new Date().toISOString() })
      } catch (error) {
        const cancelled = controller.signal.aborted
        update(job, { status: cancelled ? 'cancelled' : 'failed', phase: cancelled ? 'cancelled' : 'error', error: String(error?.message || error), finishedAt: new Date().toISOString() })
      } finally { controllers.delete(id) }
    })()
    tasks.set(id, task)
    task.finally(() => { if (tasks.get(id) === task) tasks.delete(id) })
    return { ...job }
  }

  function cancel(jobId) {
    const job = jobs.get(jobId)
    if (!job || !ACTIVE.has(job.status)) return false
    controllers.get(jobId)?.abort()
    update(job, { status: 'cancelled', phase: 'cancelled', finishedAt: new Date().toISOString() })
    return true
  }

  /** Cancel every active build (used when the plugin is disabled/unloaded). */
  function stop() {
    for (const [id, job] of jobs) {
      if (!ACTIVE.has(job.status)) continue
      try { controllers.get(id)?.abort() } catch {}
      job.status = 'cancelled'; job.phase = 'cancelled'; job.finishedAt = new Date().toISOString()
      try { persist(job) } catch {}
    }
    controllers.clear()
  }

  /** Cancel a project's active builds and wait until they settle (before deleting its map DB). */
  async function stopProject(projectId) {
    const ids = []
    for (const [id, job] of jobs) {
      if (job.projectId !== projectId || !ACTIVE.has(job.status)) continue
      try { controllers.get(id)?.abort() } catch {}
      ids.push(id)
    }
    await Promise.all(ids.map((id) => Promise.resolve(tasks.get(id) || Promise.resolve()).catch(() => {})))
    for (const id of ids) { jobs.delete(id); controllers.delete(id) }
    for (const [id, job] of [...jobs]) if (job.projectId === projectId && !ACTIVE.has(job.status)) jobs.delete(id)
    return ids.length
  }

  return { start, status, summary, cancel, stop, stopProject }
}
