import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'

/**
 * Resolve the semantic-search configuration for 「明白」.
 *
 * Priority (low → high):
 *   1. built-in defaults;
 *   2. SEMBLE_* / HF_ENDPOINT from the dsh-semble plugin's profile config
 *      (`$DSH_PROFILE_DIR/cordis.patch.yml`, the `semble-anchor` row env) —
 *      so when the user switches the Semble model, Mingbai follows it;
 *   3. Mingbai's own `config.semantic` (or legacy `config.semble` fields);
 *   4. Mingbai's runtime override in `semantic-settings.json` (UI model picker).
 *
 * No network, no side effects. Missing files simply yield empty defaults.
 */

export const DEFAULT_MODEL = 'minishlab/blink-code-16M-int8'
export const DEFAULT_CACHE_ROOT = path.join(os.homedir(), '.dsh', 'workspace-wiki-data', 'semble-cache')

/** Stable per-model folder name, so each embedding model keeps its own index. */
export function semanticModelSlug(modelName) {
  const raw = String(modelName || DEFAULT_MODEL)
  const base = raw.replace(/[\\/]+$/, '').split(/[\\/]/).pop().replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 56) || 'model'
  const hash = createHash('sha1').update(raw).digest('hex').slice(0, 8)
  return `${base}-${hash}`
}

/** Cache root owned by Mingbai; never shared with dsh-semble's default cache. */
export function semanticCacheRoot(semantic) {
  return semantic?.cacheLocation ? path.resolve(semantic.cacheLocation) : DEFAULT_CACHE_ROOT
}

/** The cache directory for one model: <root>/<slug>-<hash>. Semble keys caches only
 *  by repo path and invalidates on model mismatch, so models must not share a folder. */
export function semanticCacheFor(semantic, modelName) {
  const model = modelName || semantic?.modelName || DEFAULT_MODEL
  return path.join(semanticCacheRoot(semantic), semanticModelSlug(model))
}

/** Same key Semble uses under its cache root: sha256 of the resolved repo path. */
export function semanticRepoCacheKey(repoPath) {
  return createHash('sha256').update(path.resolve(String(repoPath))).digest('hex')
}

/** Read the `env:` map of the `semble-anchor` row from a DSH profile patch text (subset of YAML). */
export function parseSembleAnchorEnv(text) {
  const lines = String(text || '').split('\n')
  let inRow = false; const env = {}
  for (const line of lines) {
    if (/^-\s+id:\s*['"]?semble-anchor\b/.test(line)) { inRow = true; continue }
    if (inRow && /^-\s/.test(line)) break
    if (!inRow) continue
    const match = line.match(/^\s+([A-Z][A-Z0-9_]+)\s*:\s*(.*?)\s*$/)
    if (match && /^SEMBLE_|^HF_/.test(match[1])) env[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
  }
  return env
}

export function readSharedSembleEnv(profileDir = process.env.DSH_PROFILE_DIR, { readFile = fs.readFileSync } = {}) {
  if (!profileDir) return {}
  try {
    return parseSembleAnchorEnv(readFile(path.join(profileDir, 'cordis.patch.yml'), 'utf8'))
  } catch { return {} }
}

/**
 * @param {{semantic?: object, semble?: object, dshSembleEnv?: object}} config
 * @returns {{enabled:boolean, modelName:string, sparseModelName:string, cacheLocation:string, hfEndpoint:string, timeoutMs:number, content:string[], modelByLanguage:Record<string,string>, sharedEnv:object}}
 */
export function resolveSemanticConfig(config = {}, { profileDir = process.env.DSH_PROFILE_DIR, readFile, dshSembleEnv, override, bundledZhModel = '' } = {}) {
  const shared = config.dshSembleEnv && typeof config.dshSembleEnv === 'object' ? config.dshSembleEnv : (dshSembleEnv && typeof dshSembleEnv === 'object' ? dshSembleEnv : readSharedSembleEnv(profileDir, readFile ? { readFile } : {}))
  const own = { ...(config.semble || {}), ...(config.semantic || {}) }
  let modelByLanguage = own.modelByLanguage && typeof own.modelByLanguage === 'object' ? Object.fromEntries(Object.entries(own.modelByLanguage).filter(([, value]) => typeof value === 'string' && value).map(([key, value]) => [String(key), value])) : {}
  const overrideModel = override?.model && override.model !== 'auto' ? String(override.model) : ''
  const candidates = Array.isArray(own.candidates) ? own.candidates.filter((c) => c && c.model).map((c) => ({ label: String(c.label || c.model), model: String(c.model) })) : []
  const content = Array.isArray(own.content) && own.content.length ? own.content.map(String) : (Array.isArray(own.defaultContent) && own.defaultContent.length ? own.defaultContent.map(String) : ['code'])
  if (overrideModel) modelByLanguage = { ...modelByLanguage, zh: overrideModel, en: overrideModel }
  // Bundled static model: when nothing is explicitly pinned, use the bundled
  // model for all languages so both Chinese and English stay 100% offline with
  // one shared index cache (per docs/semantic-real-eval.md).
  const bundledDefault = bundledZhModel && !own.modelName && !shared.SEMBLE_MODEL_NAME && !overrideModel && !modelByLanguage.zh && !modelByLanguage.en
  if (bundledDefault) modelByLanguage = { ...modelByLanguage, zh: String(bundledZhModel), en: String(bundledZhModel) }
  return {
    enabled: own.enabled !== false,
    modelName: overrideModel || String(own.modelName || shared.SEMBLE_MODEL_NAME || (bundledDefault ? bundledZhModel : '')),
    sparseModelName: String(own.sparseModelName || shared.SEMBLE_SPARSE_MODEL_NAME || ''),
    // Always Mingbai's own cache root: never dsh-semble's shared default cache.
    cacheLocation: String(own.cacheLocation || ''),
    hfEndpoint: String(own.hfEndpoint || shared.HF_ENDPOINT || ''),
    timeoutMs: Math.max(1000, Math.min(600000, Number(own.timeoutMs) || 300000)),
    content,
    modelByLanguage,
    candidates,
    overrideModel,
    sharedEnv: shared,
  }
}

/** Pick a model for the query's language. Returns '' when the configured default should be used. */
export function pickModelForQuery(semantic, query) {
  const text = String(query || '')
  const zh = /[\u3400-\u9fff]/.test(text)
  const byLang = semantic?.modelByLanguage || {}
  if (byLang.zh && zh) return byLang.zh
  if (byLang.en && !zh) return byLang.en
  if (byLang.default) return byLang.default
  return ''
}

/** Environment overlay passed to the Semble child process. Empty strings are omitted. */
export function semanticEnv(semantic, modelName = '') {
  const env = {}
  const model = modelName || semantic?.modelName || ''
  if (model) env.SEMBLE_MODEL_NAME = model
  if (semantic?.sparseModelName) env.SEMBLE_SPARSE_MODEL_NAME = semantic.sparseModelName
  // Isolate caches per model and from dsh-semble; Semble keys caches only by repo path.
  env.SEMBLE_CACHE_LOCATION = semanticCacheFor(semantic, model)
  if (semantic?.hfEndpoint) env.HF_ENDPOINT = semantic.hfEndpoint
  return env
}

/** Short read-only description for tools and the maintenance card. */
export function describeSemanticConfig(semantic) {
  const languageModels = semantic.modelByLanguage && Object.keys(semantic.modelByLanguage).length ? semantic.modelByLanguage : null
  return {
    enabled: semantic.enabled !== false,
    model: semantic.modelName || 'default · ' + DEFAULT_MODEL,
    sparseModel: semantic.sparseModelName || 'default · minishlab/shimmer',
    cacheLocation: semanticCacheRoot(semantic),
    hfEndpoint: semantic.hfEndpoint || '',
    modelByLanguage: languageModels,
    candidates: semantic.candidates || [],
    overrideModel: semantic.overrideModel || '',
    timeoutMs: semantic.timeoutMs,
  }
}
