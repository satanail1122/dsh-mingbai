import { createApiHandler, createAiActionRoute, createLibraryRoute, createTranslatorRoute, createRefreshRoute, createMapRoute, createSemanticRoute, API_PREFIX } from './lib/api.js'
import { createAiWiki } from './lib/ai.js'
import { createHostLlm } from './lib/ai-llm.js'
import { createContentStore } from './lib/content.js'
import { createRepoWiki } from './lib/repowiki.js'
import { registerAiTools } from './lib/ai-tools.js'
import { createLibrary } from './lib/library.js'
import { createSemble } from './lib/semble.js'
import { resolveSemanticConfig, semanticCacheRoot } from './lib/semantic-config.js'
import { readSemanticOverride, writeSemanticOverride } from './lib/semantic-settings.js'
import { createTranslator } from './lib/translator.js'
import { installPersonalContext } from './lib/context.js'
import { createMapJobs } from './lib/map-jobs.js'
import { MINGBAI_SKILL } from './lib/skill.js'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-workspace-wiki'
export const inject = ['webServer']

/** Chinese-enhanced embedding model shipped inside the package (31 MB static table). */
const BUNDLED_ZH_MODEL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'models', 'semble-zh-qwen3-soupe1hn2judge-512d-int8')
const bundledZhModel = fs.existsSync(path.join(BUNDLED_ZH_MODEL, 'model.safetensors')) ? BUNDLED_ZH_MODEL : ''

export function apply(ctx, config = {}) {
  const options = {
    baseDir: config.baseDir || process.cwd(),
    sources: Array.isArray(config.sources) ? config.sources : [],
    projects: Array.isArray(config.projects) ? config.projects : [],
  }
  const dataDir = config.dataDir || path.join(os.homedir(), '.dsh', 'workspace-wiki-data')
  const mapDir = path.join(dataDir, 'maps')
  const library = createLibrary({ baseDir: options.baseDir, projects: options.projects, dataDir: config.dataDir })
  const store = createContentStore(options)
  const repo = createRepoWiki({ ...options, projects: library.list() })
  const llm = createHostLlm(ctx, config.ai || {})
  const ai = createAiWiki({ repo, llm, dataDir: config.dataDir, mapDir, config: { ...(config.ai || {}), baseDir: options.baseDir }, projects: () => library.list(), library })
  const disposePersonalContext = installPersonalContext(ctx, { library, ai, baseDir: options.baseDir, mapDir, autoRoute: config.autoRoute !== false, defaultAudience: config.audience === 'developer' ? 'developer' : 'owner' })
  const semanticConfig = resolveSemanticConfig(config, { override: readSemanticOverride(dataDir), bundledZhModel })
  const semble = createSemble({ ...(config.semble || {}), semantic: semanticConfig, env: { ...(config.semble?.env || {}), ...(process.env.SEMBLE_CACHE_LOCATION ? { SEMBLE_CACHE_LOCATION: process.env.SEMBLE_CACHE_LOCATION } : {}) } })
  const semanticCacheRootPath = semanticCacheRoot(semanticConfig)
  function setSemanticModel(model) {
    writeSemanticOverride(dataDir, model)
    const next = resolveSemanticConfig(config, { override: readSemanticOverride(dataDir), bundledZhModel })
    semble.updateSemantic(next)
    return semble.describe()
  }
  const translator = createTranslator({ repo, ai, library, llm, semble, baseDir: options.baseDir, mapDir })
  const mapJobs = createMapJobs({ repo, library, mapDir, reminder: config.mapReminder !== false, baseDir: options.baseDir })
  registerAiTools(ctx, ai, () => library.list().map((project) => project.id), translator, library, { mapDir, baseDir: options.baseDir })
  try {
    if (typeof ctx.inject === 'function') ctx.inject(['skills'], (rc) => {
      const skills = rc?.skills ?? rc
      try { skills?.register?.(MINGBAI_SKILL) } catch {}
    })
  } catch {}
  const handler = createApiHandler({
    store,
    repo,
    ai,
    library,
    translator,
    onError: (error) => {
      try {
        ctx.logger?.warn?.('workspace-wiki request failed: %s', error?.stack || error)
      } catch {}
    },
  })
  ctx.effect(() => {
    const disposers = [
      ctx.webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        auth: 'required',
        resource: (request) => handler(request),
      }),
      // Prefix resources only accept GET/HEAD. POST refresh needs a real handler route.
      ctx.webServer.register({
        kind: 'exact',
        path: `${API_PREFIX}/repowiki/refresh`,
        auth: 'required',
        handler: createRefreshRoute({ repo }),
      }),
      ctx.webServer.register({
        kind: 'exact',
        path: `${API_PREFIX}/ai/action`,
        auth: 'required',
        handler: createAiActionRoute({ ai }),
      }),
      ctx.webServer.register({
        kind: 'exact',
        path: `${API_PREFIX}/library/action`,
        auth: 'required',
        handler: createLibraryRoute({ library, repo, ai, mapJobs, baseDir: options.baseDir, mapDir, semanticCacheRoot: semanticCacheRootPath }),
      }),
      ctx.webServer.register({
        kind: 'exact',
        path: `${API_PREFIX}/translator/action`,
        auth: 'required',
        handler: createTranslatorRoute({ translator }),
      }),
      ctx.webServer.register({
        kind: 'exact',
        path: `${API_PREFIX}/map/action`,
        auth: 'required',
        handler: createMapRoute({ jobs: mapJobs }),
      }),
      ctx.webServer.register({
        kind: 'exact',
        path: `${API_PREFIX}/semantic/action`,
        auth: 'required',
        handler: createSemanticRoute({ translator, library, setSemanticModel }),
      }),
    ]
    return () => {
      for (const dispose of disposers.reverse()) {
        try { dispose?.() } catch {}
      }
      try { disposePersonalContext?.() } catch {}
      try { mapJobs.stop?.() } catch {}
      try { semble.stop?.() } catch {}
      repo.stop()
      ai.stop()
    }
  }, 'workspace-wiki: routes')
}
