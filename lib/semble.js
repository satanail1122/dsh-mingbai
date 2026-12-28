import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { appendFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveSemanticConfig, pickModelForQuery, semanticEnv, semanticCacheRoot } from './semantic-config.js'
import { isStaticModelDir } from './local-embed.js'
import { hasLocalChunks, searchLocalVectors, findLocalRelated } from './local-search.js'

const VERSION = '0.9.0'
const PREFIX = ['--from', `semble[mcp]==${VERSION}`, 'semble']
const ENV_KEYS = ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'COMSPEC', 'HF_ENDPOINT', 'HF_HOME', 'HF_HUB_CACHE', 'HF_TOKEN', 'UV_CACHE_DIR', 'UV_TOOL_DIR', 'UV_PYTHON_INSTALL_DIR', 'VIRTUAL_ENV']
const CLEAR_TARGETS = new Set(['all', 'index', 'savings', 'orphans'])

function requireAppend(file, chunk) { appendFileSync(file, chunk) }

/**
 * Mingbai's semantic-search adapter over the pinned Semble CLI (the same
 * upstream engine `dsh-semble` uses, but called directly and configured from
 * Mingbai's own semantic settings). It never imports dsh-semble and exposes no
 * arbitrary shell: only search / find-related / savings / file-types / version /
 * clear(target in allow-list).
 */
export function createSemble(config = {}) {
  let semantic = config.semantic || resolveSemanticConfig(config)
  const command = typeof config.command === 'string' && config.command ? config.command : 'uvx'
  const prefix = Array.isArray(config.args) && config.args.length ? config.args.map(String) : PREFIX
  const timeoutMs = Math.max(1000, Math.min(600000, Number(config.timeoutMs) || Number(semantic.timeoutMs) || 300000))
  const enabled = config.enabled !== false && semantic.enabled !== false
  let queue = Promise.resolve()
  const active = new Set()
  let stopped = false

  function environ(modelName) {
    const env = {}
    for (const key of Object.keys(process.env)) if (ENV_KEYS.includes(key) || key.startsWith('UV_') || key.startsWith('SEMBLE_') || key.startsWith('HF_')) env[key] = process.env[key]
    return { ...env, ...(config.env && typeof config.env === 'object' ? config.env : {}), ...semanticEnv(semantic, modelName) }
  }

  /** Run the CLI. `format: 'json'` appends `--format json`; text commands omit it. */
  async function run(argv, { signal, modelName = '', format = 'json' } = {}) {
    if (!enabled) throw new Error('Semble 语义检索已在配置中关闭')
    if (stopped) throw Object.assign(new Error('Semble 语义检索已停止'), { code: 'ABORTED' })
    const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-semble-'))
    const out = path.join(dir, 'stdout.json'), err = path.join(dir, 'stderr.txt')
    const release = queue.then(() => {}, () => {})
    let unlock; queue = new Promise((resolve) => { unlock = resolve })
    await release
    // Internal controller lets stop() abort in-flight CLI calls even when the
    // caller passed no signal; the caller's signal still propagates.
    const ctrl = new AbortController()
    const sig = ctrl.signal
    active.add(ctrl)
    const onExternalAbort = () => ctrl.abort()
    if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onExternalAbort, { once: true }) }
    try {
      return await new Promise((resolve, reject) => {
        let settled = false, timedOut = false
        const args = [...prefix, ...argv, ...(format === 'json' ? ['--format', 'json'] : [])]
        const child = spawn(command, args, { env: environ(modelName), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
        const finish = async (code, error) => {
          if (settled) return; settled = true
          if (timer) clearTimeout(timer)
          sig.removeEventListener('abort', onAbort)
          try {
            if (error) throw error
            if (timedOut) throw new Error(`Semble 本地检索超过 ${Math.round(timeoutMs / 1000)} 秒（首次建索引可能较慢）`)
            if (sig.aborted) throw Object.assign(new Error('Semble 检索已取消'), { code: 'ABORTED' })
            if (code !== 0) { const detail = (await readFile(err, 'utf8').catch(() => '')).trim().slice(-500); throw new Error(`Semble 未完成（退出码 ${code}）${detail ? `：${detail}` : ''}`) }
            const raw = await readFile(out, 'utf8')
            if (format !== 'json') return resolve(raw.trim())
            let parsed
            try { parsed = JSON.parse(raw) } catch { throw new Error('Semble 返回的不是有效 JSON') }
            if (typeof parsed?.error === 'string' && /^No (?:results|related chunks) found/i.test(parsed.error)) return resolve([])
            if (!Array.isArray(parsed?.results)) throw new Error('Semble 返回缺少 results 列表')
            resolve(parsed.results.flatMap((hit) => hit && typeof hit.file_path === 'string' ? [{ file: hit.file_path, startLine: Number.isFinite(hit.start_line) ? hit.start_line : null, endLine: Number.isFinite(hit.end_line) ? hit.end_line : null, score: Number.isFinite(hit.score) ? hit.score : null, snippet: typeof hit.content === 'string' ? hit.content : '' }] : []))
          } catch (e) { reject(e) } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}) }
        }
        child.stdout?.on('data', (chunk) => { try { requireAppend(out, chunk) } catch {} })
        child.stderr?.on('data', (chunk) => { try { requireAppend(err, chunk) } catch {} })
        let timer
        const onAbort = () => { try { child.kill('SIGTERM'); setTimeout(() => { try { child.kill('SIGKILL') } catch {} }, 1500).unref?.() } catch {} }
        sig.addEventListener('abort', onAbort, { once: true })
        if (sig.aborted) onAbort()
        timer = setTimeout(() => { timedOut = true; try { child.kill('SIGTERM') } catch {}; setTimeout(() => { try { child.kill('SIGKILL') } catch {} }, 1500).unref?.() }, timeoutMs); timer.unref?.()
        child.on('error', (error) => finish(null, error?.code === 'ENOENT' ? new Error('未找到 uvx，无法使用本地语义检索；基础定位仍可使用') : error))
        child.on('close', (code) => finish(code))
      })
    } finally {
      active.delete(ctrl)
      signal?.removeEventListener('abort', onExternalAbort)
      unlock()
    }
  }

  function modelFor(query, explicit) {
    if (explicit) return String(explicit)
    return pickModelForQuery(semantic, query) || semantic.modelName || ''
  }

  return {
    describe() {
      const activeModel = semantic.modelName || 'minishlab/blink-code-16M-int8'
      const native = isStaticModelDir(activeModel)
      return {
        engine: native ? '明白原生语义引擎（纯 Node Model2Vec）' : '明白语义检索 / Semble', version: VERSION, enabled,
        mode: native ? 'native-model2vec' : 'semble-cli',
        command: native ? 'node-native' : command.split(path.sep).pop(), available: true,
        model: activeModel,
        modelByLanguage: semantic.modelByLanguage && Object.keys(semantic.modelByLanguage).length ? semantic.modelByLanguage : null,
        candidates: semantic.candidates || [],
        overrideModel: semantic.overrideModel || 'auto',
        cacheRoot: semanticCacheRoot(semantic),
      }
    },
    semanticConfig: () => semantic,
    /** Which embedding model a query in this language would actually use. */
    modelForQuery: (query) => modelFor(query, '') || 'minishlab/blink-code-16M-int8',
    /** Hot-swap the resolved semantic config (after the UI changes the model). */
    updateSemantic(next) {
      if (next && typeof next === 'object') semantic = next
      return semantic
    },
    /** Abort every in-flight CLI call and refuse new ones (plugin disable). */
    stop() {
      stopped = true
      for (const ctrl of active) { try { ctrl.abort() } catch {} }
      active.clear()
    },
    async search(projectRoot, query, { topK = 10, snippetLines = 12, content = semantic.content || ['code'], signal, modelName = '', contentTypes = null, dbPath = '' } = {}) {
      if (!enabled) throw new Error('Semble 语义检索已在配置中关闭')
      if (stopped) throw Object.assign(new Error('Semble 语义检索已停止'), { code: 'ABORTED' })
      const q = String(query || '').trim()
      if (!q) throw new Error('缺少检索描述')
      const chosenModel = modelFor(q, modelName)
      if (dbPath && isStaticModelDir(chosenModel) && hasLocalChunks(dbPath, { requireVectors: true })) {
        return searchLocalVectors(dbPath, q, { modelDir: chosenModel, topK, snippetLines })
      }
      return run(['search', q, projectRoot, '--top-k', String(Math.max(1, Math.min(20, topK))), '--max-snippet-lines', String(snippetLines), '--content', ...(contentTypes || content)], { signal, modelName: chosenModel })
    },
    async related(projectRoot, file, line, { topK = 5, snippetLines = 8, signal, modelName = '', contentTypes = null, dbPath = '' } = {}) {
      if (!enabled) throw new Error('Semble 语义检索已在配置中关闭')
      if (stopped) throw Object.assign(new Error('Semble 语义检索已停止'), { code: 'ABORTED' })
      const chosenModel = modelFor('', modelName)
      if (dbPath && isStaticModelDir(chosenModel) && hasLocalChunks(dbPath, { requireVectors: true })) {
        return findLocalRelated(dbPath, file, line, { topK, snippetLines })
      }
      return run(['find-related', file, String(Math.max(1, Math.trunc(line))), projectRoot, '--top-k', String(Math.max(1, Math.min(10, topK))), '--max-snippet-lines', String(snippetLines), '--content', ...(contentTypes || ['code'])], { signal, modelName: chosenModel })
    },
    /** Human-readable token savings report. */
    async stats({ signal } = {}) { return run(['savings'], { signal, format: 'text' }) },
    async fileTypes({ signal } = {}) { return run(['file-types'], { signal }) },
    async version({ signal } = {}) { return run(['--version'], { signal, format: 'text' }) },
    async clear(target, { signal } = {}) {
      const name = String(target || '').trim()
      if (!CLEAR_TARGETS.has(name)) throw new Error('clear 只接受 index / savings / orphans / all')
      return run(['clear', name], { signal, format: 'text' })
    },
  }
}
