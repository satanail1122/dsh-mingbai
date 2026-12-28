import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { removeMapReminder } from './map-reminder.js'
import { semanticRepoCacheKey } from './semantic-config.js'
import { isValidSemanticModel } from './semantic-settings.js'

export const API_PREFIX = '/api/dsh-workspace-wiki'

const BASE_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...BASE_HEADERS,
      'content-type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  })
}

function errorResponse(status, error, code) {
  return jsonResponse({ error, code }, status)
}

/**
 * Defense-in-depth for state-changing POSTs (the routes already require host
 * session auth): reject non-JSON bodies (blocks cross-site form posts) and
 * cross-origin requests. Missing headers are allowed so local/tests clients work.
 */
function rejectWrite(req) {
  const type = String(req?.headers?.['content-type'] || '')
  if (type && !/application\/json/i.test(type)) return { status: 415, error: '写操作只接受 application/json', code: 'unsupported_media_type' }
  const origin = req?.headers?.origin
  const host = req?.headers?.host
  if (origin && host) {
    try { if (new URL(origin).host !== host) return { status: 403, error: '跨站写操作被拒绝', code: 'cross_origin' } } catch {}
  }
  return null
}

function numberParam(value) {
  if (value === null || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function createApiHandler({ store, repo, ai, library, onError } = {}) {
  async function dispatch(request) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith(API_PREFIX)) return errorResponse(404, '未找到接口', 'not_found')
    let route = url.pathname.slice(API_PREFIX.length) || '/'
    const method = request.method.toUpperCase()
    if (route === '/index') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      const index = await store.refresh()
      return jsonResponse({
        ...index,
        repoWiki: { projects: repo ? repo.list() : [] },
      })
    }
    if (route === '/article') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      await store.refresh()
      const id = url.searchParams.get('id')
      if (!id) return errorResponse(400, '缺少文章 id', 'invalid_request')
      const article = store.getArticle(id)
      if (!article) return errorResponse(404, '文章不存在或已移除', 'not_found')
      return jsonResponse({ article })
    }
    if (route === '/asset') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      const id = url.searchParams.get('id')
      if (!id) return errorResponse(400, '缺少图片 id', 'invalid_request')
      const asset = await store.getAsset(id)
      if (!asset) return errorResponse(404, '图片不存在或未获准', 'not_found')
      return new Response(asset.bytes, {
        status: 200,
        headers: {
          ...BASE_HEADERS,
          'content-type': asset.mime,
          'content-length': String(asset.bytes.length),
          'content-security-policy': "sandbox; default-src 'none'",
          'content-disposition': 'inline',
        },
      })
    }
    if (route === '/search') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      const q = url.searchParams.get('q') ?? ''
      if ([...q].length > 200) return errorResponse(400, '搜索词过长', 'invalid_request')
      await store.refresh()
      const docs = store.search(q)
      const repoHits = repo ? repo.search(q, 24) : []
      return jsonResponse({
        query: q,
        results: [
          ...docs,
          ...repoHits.map((hit) => ({
            ...hit,
            section: 'repowiki',
            sourceTitle: hit.subtitle?.split(' · ')[0] ?? 'RepoWiki',
          })),
        ].slice(0, 64),
      })
    }
    if (route === '/repowiki/projects') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      return jsonResponse({ projects: repo ? repo.list() : [] })
    }
    if (route === '/repowiki/snapshot') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      if (!repo) return errorResponse(404, 'RepoWiki 未启用', 'not_configured')
      const id = url.searchParams.get('id')
      if (!id) return errorResponse(400, '缺少项目 id', 'invalid_request')
      try {
        return jsonResponse(repo.getProject(id))
      } catch (error) {
        if (/未登记/.test(String(error?.message))) return errorResponse(404, '项目未登记', 'not_found')
        throw error
      }
    }
    if (route === '/repowiki/refresh') {
      if (method !== 'POST') return errorResponse(405, '只允许 POST', 'method_not_allowed')
      const reject = rejectWrite(request); if (reject) return errorResponse(reject.status, reject.error, reject.code)
      if (!repo) return errorResponse(404, 'RepoWiki 未启用', 'not_configured')
      let body
      try {
        const text = await request.text()
        if (text.length > 4096) return errorResponse(413, '请求体过大', 'invalid_request')
        body = JSON.parse(text)
      } catch {
        return errorResponse(400, '请求体不是有效 JSON', 'invalid_request')
      }
      const id = typeof body?.projectId === 'string' ? body.projectId : ''
      if (!id) return errorResponse(400, '缺少项目 id', 'invalid_request')
      try {
        return jsonResponse(repo.refresh(id), 202)
      } catch (error) {
        if (/未登记/.test(String(error?.message))) return errorResponse(404, '项目未登记', 'not_found')
        throw error
      }
    }
    if (route === '/repowiki/source') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      if (!repo) return errorResponse(404, 'RepoWiki 未启用', 'not_configured')
      const project = url.searchParams.get('project') ?? ''
      const file = url.searchParams.get('file') ?? ''
      if (!project || !file) return errorResponse(400, '缺少项目或文件 id', 'invalid_request')
      try {
        const source = await repo.getSource(project, file, {
          line: numberParam(url.searchParams.get('line')),
          offset: numberParam(url.searchParams.get('offset')),
          limit: numberParam(url.searchParams.get('limit')),
        })
        if (!source) return errorResponse(404, '源码文件不存在或未登记', 'not_found')
        return jsonResponse(source)
      } catch (error) {
        if (/未登记/.test(String(error?.message))) return errorResponse(404, '项目未登记', 'not_found')
        throw error
      }
    }
    if (route === '/ai/status') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      if (!ai) return errorResponse(404, 'AI 知识功能未启用', 'not_configured')
      const id = url.searchParams.get('projectId')
      if (!id) return errorResponse(400, '缺少项目 id', 'invalid_request')
      try { return jsonResponse(await ai.status(id)) } catch (error) {
        if (/未登记/.test(String(error?.message))) return errorResponse(404, '项目未登记', 'not_found')
        throw error
      }
    }
    if (route === '/library') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      if (!library) return jsonResponse({ projects: [] })
      return jsonResponse({ projects: library.list().map((project) => ({ ...project, profile: library.profile(project.id), notes: library.notes(project.id) })), dataDir: library.dir || null, corruptFiles: library.corruptFiles || [] })
    }
    if (route === '/ai/data') {
      if (method !== 'GET') return errorResponse(405, '只允许读取', 'method_not_allowed')
      if (!ai) return errorResponse(404, 'AI 知识功能未启用', 'not_configured')
      const id = url.searchParams.get('projectId')
      if (!id) return errorResponse(400, '缺少项目 id', 'invalid_request')
      try { return jsonResponse(await ai.data(id)) } catch (error) {
        if (/未登记/.test(String(error?.message))) return errorResponse(404, '项目未登记', 'not_found')
        throw error
      }
    }
    return errorResponse(404, '未找到接口', 'not_found')
  }

  return async function handle(request) {
    try {
      const response = await dispatch(request)
      if (request.method === 'HEAD' && response.status === 200) {
        return new Response(null, { status: response.status, headers: response.headers })
      }
      return response
    } catch (error) {
      try { onError?.(error) } catch {}
      return errorResponse(500, '插件内部错误，请查看宿主日志', 'internal_error')
    }
  }
}

/** Node request handler for AI mutations (POST/PATCH etc. cannot use a resource route). */
export function createAiActionRoute({ ai } = {}) {
  return async function handleAiAction(req, res) {
    const send = (status, payload) => {
      if (res.writableEnded) return
      const bytes = Buffer.from(JSON.stringify(payload))
      res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-length': String(bytes.length) })
      res.end(bytes)
    }
    try {
      if (String(req.method || '').toUpperCase() !== 'POST') return send(405, { error: '只允许 POST', code: 'method_not_allowed' })
      const reject = rejectWrite(req); if (reject) return send(reject.status, { error: reject.error, code: reject.code })
      if (!ai) return send(404, { error: 'AI 知识功能未启用', code: 'not_configured' })
      const chunks = []
      let size = 0
      let tooLarge = false
      for await (const chunk of req) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += bytes.length
        if (size > 262144) { tooLarge = true; chunks.length = 0 } else if (!tooLarge) chunks.push(bytes)
      }
      if (tooLarge) return send(413, { error: '请求体过大', code: 'invalid_request' })
      let body
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return send(400, { error: '请求体不是有效 JSON', code: 'invalid_request' }) }
      const projectId = typeof body?.projectId === 'string' ? body.projectId : ''
      if (!projectId) return send(400, { error: '缺少项目 id', code: 'invalid_request' })
      const action = String(body.action || '')
      try {
        if (action === 'generate') return send(202, await ai.start(projectId, body))
        if (['pause', 'resume', 'cancel'].includes(action)) return send(200, ai.control(projectId, action))
        if (action === 'edit') return send(200, await ai.edit(projectId, body.kind === 'card' ? 'card' : 'page', String(body.id || ''), body.patch || {}))
        if (action === 'restore') return send(200, await ai.restore(projectId, body.kind === 'card' ? 'card' : 'page', String(body.id || ''), Number(body.version ?? -1)))
        if (action === 'export') return send(200, await ai.exportData(projectId))
        if (action === 'import') return send(200, await ai.importData(projectId))
        if (action === 'linkRelation') return send(200, await ai.linkRelation(projectId, body))
        if (action === 'unlinkRelation') return send(200, await ai.unlinkRelation(projectId, body))
        if (action === 'getPlan') return send(200, await ai.getPlan(projectId))
        if (action === 'savePlan') return send(200, await ai.savePlan(projectId, String(body.yaml || '')))
        if (action === 'resetBaseline') return send(200, await ai.resetBaseline(projectId))
        if (action === 'approveProposal') return send(200, await ai.approveProposal(projectId, String(body.proposalId || ''), body.patch || {}))
        if (action === 'rejectProposal') return send(200, await ai.rejectProposal(projectId, String(body.proposalId || '')))
        return send(400, { error: '未知的 AI 操作', code: 'invalid_request' })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (/未登记|不存在/.test(message)) return send(404, { error: message, code: 'not_found' })
        return send(409, { error: message, code: 'ai_operation_failed' })
      }
    } catch {
      send(500, { error: '插件内部错误，请查看宿主日志', code: 'internal_error' })
    }
  }
}

/** Personal project library mutations. LOCAL single-user library, still session-authenticated. */
export function createLibraryRoute({ library, repo, ai, mapJobs, baseDir = process.cwd(), mapDir, semanticCacheRoot } = {}) {
  return async function handleLibrary(req, res) {
    const send = (status, payload) => { if (res.writableEnded) return; const bytes = Buffer.from(JSON.stringify(payload)); res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-length': String(bytes.length) }); res.end(bytes) }
    try {
      if (String(req.method || '').toUpperCase() !== 'POST') return send(405, { error: '只允许 POST' })
      const reject = rejectWrite(req); if (reject) return send(reject.status, { error: reject.error, code: reject.code })
      if (!library) return send(404, { error: '项目库未启用' })
      const chunks = []; let size = 0
      for await (const chunk of req) { const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); size += bytes.length; if (size > 131072) return send(413, { error: '请求体过大' }); chunks.push(bytes) }
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return send(400, { error: '无效 JSON' }) }
      const action = String(body?.action || '')
      try {
        let result
        if (action === 'addProject') { result = library.addProject(body); repo?.registerProject?.(result.project) }
        else if (action === 'updateProject') result = library.updateProject(String(body.projectId || ''), body.patch || {})
        else if (action === 'removeProject') result = library.removeProject(String(body.projectId || ''))
        else if (action === 'deleteProject') {
          const projectId = String(body.projectId || '')
          if (!projectId) return send(400, { error: '缺少项目 id' })
          if (body.confirm !== true) return send(400, { error: '删除明白资料需要确认' })
          const project = library.list().find((p) => p.id === projectId)
          if (!project) return send(404, { error: '未登记的项目' })
          const removed = []
          try { await mapJobs?.stopProject?.(projectId) } catch {}
          try { await ai?.purge?.(projectId) } catch {}
          try { repo?.forget?.(projectId) } catch {}
          if (mapDir) {
            for (const suffix of ['', '-wal', '-shm']) {
              const file = path.join(mapDir, `${projectId}.sqlite${suffix}`)
              try { await fs.unlink(file); removed.push(path.basename(file)) } catch (error) { if (error?.code !== 'ENOENT') removed.push(`${path.basename(file)}:failed`) }
            }
          }
          try {
            const root = path.resolve(baseDir, project.path || '')
            if (semanticCacheRoot && project.path) {
              const key = semanticRepoCacheKey(root)
              let dirs = []
              try { dirs = await fs.readdir(semanticCacheRoot) } catch {}
              for (const sub of dirs) { try { await fs.rm(path.join(semanticCacheRoot, sub, key), { recursive: true, force: true }) } catch {} }
            }
            if (project.path && existsSync(root) && root !== path.resolve(baseDir)) {
              try { await removeMapReminder({ projectRoot: root }) } catch {}
            }
          } catch {}
          result = { ...library.purgeProject(projectId), removed }
        }
        else if (action === 'addNote') result = { note: library.addNote(String(body.projectId || ''), body) }
        else if (action === 'deleteNote') result = library.deleteNote(String(body.projectId || ''), String(body.id || ''))
        else if (action === 'backupData') result = { backup: library.backupData(body.destination) }
        else if (action === 'restoreData') { result = { restore: library.restoreData(body.source) }; ai?.reloadAll?.() }
        else return send(400, { error: '未知项目库操作' })
        if (action === 'updateProject' && result.project) repo?.registerProject?.(result.project)
        return send(200, { ok: true, ...result, projects: library.list().map((project) => ({ ...project, profile: library.profile(project.id), notes: library.notes(project.id) })) })
      } catch (error) { return send(400, { error: error instanceof Error ? error.message : String(error) }) }
    } catch { send(500, { error: '项目库内部错误' }) }
  }
}

/** Problem translator: read-only Q&A, candidate localization, requirement handoff. */
export function createTranslatorRoute({ translator } = {}) {
  return async function handleTranslator(req, res) {
    const send = (status, payload) => { if (res.writableEnded) return; const bytes = Buffer.from(JSON.stringify(payload)); res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-length': String(bytes.length) }); res.end(bytes) }
    try {
      if (String(req.method || '').toUpperCase() !== 'POST') return send(405, { error: '只允许 POST' })
      const reject = rejectWrite(req); if (reject) return send(reject.status, { error: reject.error, code: reject.code })
      if (!translator) return send(404, { error: '问题翻译器未启用' })
      const chunks = []; let size = 0
      for await (const chunk of req) { size += chunk.length; if (size > 65536) return send(413, { error: '请求体过大' }); chunks.push(chunk) }
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return send(400, { error: '无效 JSON' }) }
      const projectId = String(body?.projectId || '')
      if (!projectId) return send(400, { error: '缺少项目' })
      try {
        if (body.action === 'locate') return send(200, await translator.locate(projectId, String(body.text || body.desired || ''), {}))
        if (body.action === 'ask') return send(200, await translator.ask(projectId, String(body.question || '').trim()))
        if (body.action === 'ticket') return send(200, await translator.ticket(projectId, body))
        return send(400, { error: '未知操作' })
      } catch (error) { return send(409, { error: error instanceof Error ? error.message : String(error) }) }
    } catch { send(500, { error: '问题翻译器内部错误' }) }
  }
}

/**
 * DSH resource routes serve GET/HEAD only. RepoWiki refresh is therefore an
 * exact handler route (Node req/res) registered beside the read-only prefix.
 */
export function createRefreshRoute({ repo } = {}) {
  return async function handleRefresh(req, res) {
    const send = (status, payload, extra = {}) => {
      if (res.writableEnded) return
      const bytes = Buffer.from(JSON.stringify(payload))
      res.writeHead(status, {
        ...BASE_HEADERS,
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(bytes.length),
        ...extra,
      })
      res.end(bytes)
    }
    try {
      if (String(req.method || '').toUpperCase() !== 'POST') {
        send(405, { error: '只允许 POST', code: 'method_not_allowed' }, { allow: 'POST' })
        return
      }
      const reject = rejectWrite(req); if (reject) return send(reject.status, { error: reject.error, code: reject.code })
      if (!repo) {
        send(404, { error: 'RepoWiki 未启用', code: 'not_configured' })
        return
      }
      const chunks = []
      let size = 0
      let tooLarge = false
      for await (const chunk of req) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += bytes.length
        if (size > 4096) {
          tooLarge = true
          chunks.length = 0
        } else if (!tooLarge) chunks.push(bytes)
      }
      if (tooLarge) {
        send(413, { error: '请求体过大', code: 'invalid_request' })
        return
      }
      let body
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        send(400, { error: '请求体不是有效 JSON', code: 'invalid_request' })
        return
      }
      const id = typeof body?.projectId === 'string' ? body.projectId : ''
      if (!id) {
        send(400, { error: '缺少项目 id', code: 'invalid_request' })
        return
      }
      try {
        send(202, repo.refresh(id))
      } catch (error) {
        if (/未登记/.test(String(error?.message))) send(404, { error: '项目未登记', code: 'not_found' })
        else throw error
      }
    } catch {
      send(500, { error: '插件内部错误，请查看宿主日志', code: 'internal_error' })
    }
  }
}

/** Explicit manual map maintenance only: status/start/cancel. Never auto-starts on GET/page load. */
export function createMapRoute({ jobs } = {}) {
  return async function handleMap(req, res) {
    const send = (status, payload) => { if (res.writableEnded) return; const bytes = Buffer.from(JSON.stringify(payload)); res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-length': String(bytes.length) }); res.end(bytes) }
    try {
      if (String(req.method || '').toUpperCase() !== 'POST') return send(405, { error: '只允许 POST' })
      const reject = rejectWrite(req); if (reject) return send(reject.status, { error: reject.error, code: reject.code })
      if (!jobs) return send(404, { error: '地图构建任务未启用' })
      const chunks = []; let size = 0
      for await (const chunk of req) { size += chunk.length; if (size > 65536) return send(413, { error: '请求体过大' }); chunks.push(chunk) }
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return send(400, { error: '无效 JSON' }) }
      if (body.action === 'status') {
        const projectId = String(body.projectId || ''); const jobId = String(body.jobId || '')
        if (!projectId && !jobId) return send(400, { error: '缺少项目' })
        return send(200, await jobs.status({ jobId: jobId || undefined, projectId: projectId || undefined }))
      }
      const projectId = String(body?.projectId || '')
      if (body.action === 'start') { if (!projectId) return send(400, { error: '缺少项目' }); return send(202, { job: await jobs.start(projectId) }) }
      if (body.action === 'cancel') { const jobId = String(body.jobId || ''); if (!jobId) return send(400, { error: '缺少任务' }); return send(200, { cancelled: jobs.cancel(jobId) }) }
      if (body.action === 'summary') { if (!projectId) return send(400, { error: '缺少项目' }); return send(200, { map: await jobs.summary(projectId) }) }
      return send(400, { error: '未知操作' })
    } catch (error) {
      const code = error?.code
      const status = code === 'EEXIST' ? 409 : code === 'ENOPROJECT' ? 404 : code === 'EINVAL' ? 400 : 500
      return send(status, { error: error instanceof Error ? error.message : String(error) })
    }
  }
}


/** Semantic-search status / stats / clearStats. POST only, same auth boundary as map/action. */
export function createSemanticRoute({ translator, library, setSemanticModel } = {}) {
  return async function handleSemantic(req, res) {
    const send = (status, payload) => {
      if (res.writableEnded) return
      const bytes = Buffer.from(JSON.stringify(payload))
      res.writeHead(status, { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-length': String(bytes.length) })
      res.end(bytes)
    }
    // projectId is used to build a SQLite path; only registered projects are
    // allowed so a crafted id cannot read/create databases outside the map dir.
    const knownProject = (id) => !library || library.list().some((p) => p.id === id)
    try {
      if (String(req.method || '').toUpperCase() !== 'POST') return send(405, { error: '只允许 POST' })
      const reject = rejectWrite(req); if (reject) return send(reject.status, { error: reject.error, code: reject.code })
      if (!translator) return send(404, { error: '语义检索未启用' })
      const chunks = []; let size = 0
      for await (const chunk of req) { size += chunk.length; if (size > 65536) return send(413, { error: '请求体过大' }); chunks.push(chunk) }
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return send(400, { error: '无效 JSON' }) }
      const projectId = String(body?.projectId || '')
      if (projectId && !knownProject(projectId)) return send(400, { error: '未登记的项目', code: 'invalid_request' })
      if (body.action === 'status') return send(200, { semantic: translator.describe(), ...(projectId ? translator.semanticStats(projectId) : {}) })
      if (body.action === 'stats') { if (!projectId) return send(400, { error: '缺少项目' }); return send(200, translator.semanticStats(projectId)) }
      if (body.action === 'clearStats') { if (!projectId) return send(400, { error: '缺少项目' }); return send(200, { cleared: translator.clearSemanticStats(projectId) }) }
      if (body.action === 'setModel') {
        if (typeof setSemanticModel !== 'function') return send(400, { error: '当前不支持切换语义模型' })
        const model = String(body.model || 'auto').trim() || 'auto'
        const candidates = translator.describe?.().candidates || []
        if (!isValidSemanticModel(model, candidates)) return send(400, { error: '未知的语义模型选项' })
        try { return send(200, { ok: true, semantic: await setSemanticModel(model) }) } catch (error) { return send(400, { error: error instanceof Error ? error.message : String(error) }) }
      }
      return send(400, { error: '未知操作' })
    } catch (error) { return send(500, { error: error instanceof Error ? error.message : String(error) }) }
  }
}
