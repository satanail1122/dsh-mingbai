import { readFile, realpath, stat } from 'node:fs/promises'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'

import { analyzeProject } from '../vendor/project-compass/analyze.js'
import { createCache } from '../vendor/project-compass/cache.js'
import { stripMapReminder } from './map-reminder.js'

const ANALYZER_EXCLUDES = [
  '.codewiki', '.project-compass', 'docs/project-compass', 'node_modules', '.git', '.dsh-workspace-wiki',
  // Generated/duplicated working trees and tool state: never treat these as a second copy of the product.
  '.worktrees', '.better-harness', '.p0-backups', '.stress', '.stress-toolchain', '.superpowers', '.trae', '.qoder', '.vscode', '.workbuddy',
  'dist', 'build', 'coverage', '.venv', 'venv', '__pycache__', '.gocache', '.gradle', '.pytest_cache', '.mypy_cache', '.tox', 'vendor', 'third_party', 'target',
  // Images/logs/bundled artifacts are not source and must not consume the source scan budget.
  '**/*.png', '**/*.jpg', '**/*.jpeg', '**/*.webp', '**/*.gif', '**/*.bmp', '**/*.ico', '**/*.wav', '**/*.mp3', '**/*.mp4', '**/*.mov', '**/*.pdf', '**/*.zip', '**/*.gz', '**/*.tgz', '**/*.7z', '**/*.rar', '**/*.log', '**/*.jsonl', '**/*.tsv',
]
const STALE_IGNORED_DIRS = new Set(['.git', 'node_modules', '.codewiki', '.project-compass', 'docs/project-compass', '.venv', 'venv', 'dist', 'build', '__pycache__', '.next', '.cache', '.dsh-workspace-wiki', '.worktrees', '.better-harness', '.p0-backups', '.stress', '.stress-toolchain', '.superpowers', '.trae', '.qoder', '.vscode', '.workbuddy', 'coverage'])
const MAX_SOURCE_BYTES = 2 * 1024 * 1024
const EMPTY_GRAPH = () => ({ nodes: [], edges: [], cycles: [] })

/**
 * The change-detection walk must cover what the analyzer actually reads. The old
 * walk covered every file in the tree, so vendored dependencies, screenshots,
 * logs and 明白's own reminder files flipped "源码有更新" while nothing analyzed
 * had changed. Bump this when the scope or signature format changes: baselines
 * recorded under an older version are re-taken silently instead of reported as a change.
 */
const FINGERPRINT_VERSION = 2
const FINGERPRINT_IGNORED_DIRS = new Set([...STALE_IGNORED_DIRS, 'vendor', 'third_party', 'target', '.gocache', '.gradle', '.pytest_cache', '.mypy_cache', '.tox'])
// Same artifact families ANALYZER_EXCLUDES keeps out of the source scan, plus our own backups.
const FINGERPRINT_SKIPPED_EXT = /\.(png|jpe?g|webp|gif|bmp|ico|wav|mp3|mp4|mov|avi|pdf|zip|gz|tgz|bz2|xz|7z|rar|log|jsonl|tsv|bak|tmp|swp|class|pyc|o|a|so|dylib|dll|exe|bin|dat|sqlite|sqlite-wal|sqlite-shm)$/i
const MANAGED_INSTRUCTION_BASENAMES = new Set(['agent.md', 'project.md', 'agents.md', 'claude.md', 'claude.local.md', 'agents.local.md'])

/**
 * Root instruction files carry 明白's managed reminder block, so their mtime moves
 * whenever the map is rebuilt. Sign them by the content left after stripping that
 * block: our own writes stay invisible, while a hand-edited convention still counts
 * as a project change. A file that holds nothing but the block is not tracked at all.
 */
function managedInstructionSignature(abs, rel) {
  if (rel.includes('/')) return undefined
  if (!MANAGED_INSTRUCTION_BASENAMES.has(rel.toLowerCase())) return undefined
  let text
  try { text = readFileSync(abs, 'utf8') } catch { return null }
  const stripped = stripMapReminder(text)
  if (!stripped) return null
  return `managed:${createHash('sha1').update(stripped).digest('hex').slice(0, 16)}`
}

function fingerprintTree(root) {
  const result = {}
  function walk(abs, rel) {
    let entries
    try {
      entries = readdirSync(abs, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const nextAbs = path.join(abs, entry.name)
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (FINGERPRINT_IGNORED_DIRS.has(entry.name) || nextRel === 'docs/project-compass') continue
        walk(nextAbs, nextRel)
      } else if (entry.isFile()) {
        if (FINGERPRINT_SKIPPED_EXT.test(entry.name)) continue
        const managed = managedInstructionSignature(nextAbs, nextRel)
        if (managed === null) continue
        if (managed !== undefined) { result[nextRel] = managed; continue }
        try {
          const info = statSync(nextAbs)
          result[nextRel] = `${info.size}:${Math.trunc(info.mtimeMs)}`
        } catch {}
      }
    }
  }
  walk(root, '')
  return result
}

function sameTree(left, right) {
  const a = Object.keys(left || {})
  const b = Object.keys(right || {})
  if (a.length !== b.length) return false
  for (const key of a) {
    if (!Object.prototype.hasOwnProperty.call(right, key) || left[key] !== right[key]) return false
  }
  return true
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function normalizeGraph(graph) {
  const source = graph && typeof graph === 'object' ? graph : {}
  return {
    nodes: Array.isArray(source.nodes) ? clone(source.nodes) : [],
    edges: Array.isArray(source.edges) ? clone(source.edges) : [],
    cycles: Array.isArray(source.cycles) ? clone(source.cycles) : [],
  }
}

export function buildRepoSnapshot({ project, result, revision = 1, analyzedAt = new Date().toISOString() }) {
  const ir = result?.ir ?? {}
  const stats = {
    modules: Number(ir.stats?.modules ?? ir.modules?.length ?? 0),
    files: Number(ir.stats?.files ?? ir.files?.length ?? 0),
    sourceFiles: Number(ir.stats?.sourceFiles ?? 0),
    symbols: Number(ir.stats?.symbols ?? ir.symbols?.length ?? 0),
    loc: Number(ir.stats?.loc ?? 0),
    imports: Number(ir.stats?.imports ?? 0),
    calls: Number(ir.stats?.calls ?? 0),
    routes: Number(ir.stats?.routes ?? ir.routes?.length ?? 0),
    unresolvedCalls: Number(ir.stats?.unresolvedCalls ?? 0),
    externalImports: Number(ir.stats?.externalImports ?? 0),
    languages: Array.isArray(ir.stats?.languages) ? clone(ir.stats.languages) : [],
  }
  const symbolsByModule = new Map()
  for (const symbol of Array.isArray(ir.symbols) ? ir.symbols : []) {
    if (!symbolsByModule.has(symbol.moduleId)) symbolsByModule.set(symbol.moduleId, [])
    symbolsByModule.get(symbol.moduleId).push({
      id: symbol.id,
      name: symbol.name,
      kind: symbol.kind,
      line: symbol.line,
      endLine: symbol.endLine ?? null,
      exported: symbol.exported === true,
      parent: symbol.parent ?? null,
      signature: symbol.signature ?? '',
      doc: symbol.doc ?? null,
      loc: symbol.loc ?? 0,
      fanIn: symbol.fanIn ?? 0,
      fanOut: symbol.fanOut ?? 0,
      risk: symbol.risk ?? 'low',
      fileId: symbol.fileId,
    })
  }
  const modules = (Array.isArray(ir.modules) ? ir.modules : []).map((module) => ({
    id: module.id,
    name: module.name,
    dir: module.dir,
    language: module.language ?? 'unknown',
    kind: module.kind ?? 'other',
    loc: Number(module.loc ?? 0),
    symbolCount: Number(module.symbolCount ?? 0),
    files: Array.isArray(module.files) ? clone(module.files) : [],
    entrypoints: clone(module.entrypoints ?? []),
    dependsOn: clone(module.dependsOn ?? []),
    dependedOnBy: clone(module.dependedOnBy ?? []),
    risk: module.risk ?? 'low',
    notes: clone(module.notes ?? []),
    symbols: symbolsByModule.get(module.id) ?? [],
  }))
  const files = (Array.isArray(ir.files) ? ir.files : []).map((file) => ({
    id: file.id,
    moduleId: file.moduleId,
    language: file.language ?? 'text',
    kind: file.kind ?? 'other',
    loc: Number(file.loc ?? 0),
    bytes: Number(file.bytes ?? 0),
    parse: file.parse ?? 'skipped',
    symbolCount: Array.isArray(file.symbols) ? file.symbols.length : 0,
    warnings: clone(file.warnings ?? []),
  }))
  const graphIn = ir.graph && typeof ir.graph === 'object' ? ir.graph : {}
  const graph = {
    module: normalizeGraph(graphIn.module),
    file: normalizeGraph(graphIn.file),
    symbol: normalizeGraph(graphIn.symbol),
  }
  // Make graph nodes self-describing without exposing internal file contents.
  for (const node of graph.module.nodes) {
    const module = modules.find((item) => item.id === node.id)
    if (module) {
      node.risk = module.risk
      node.entrypoints = module.entrypoints
    }
  }
  const rawProfile = ir.profileSummary ?? result?.profile ?? {}
  const profile = {
    ecosystems: clone(rawProfile.ecosystems ?? []),
    kinds: clone(rawProfile.kinds ?? []),
    commands: clone(rawProfile.commands ?? []),
    entrypoints: clone(rawProfile.entrypoints ?? []),
    tests: clone(rawProfile.tests ?? {}),
    deps: clone(rawProfile.deps ?? {}),
    gaps: clone(rawProfile.gaps ?? []),
    docs: clone(rawProfile.docs ?? []).filter((item) => typeof item === 'string' && !item.startsWith('.project-compass')),
    containers: clone(rawProfile.containers ?? []),
    ci: clone(rawProfile.ci ?? []),
  }
  const warnings = [...new Set([
    ...(Array.isArray(result?.warnings) ? result.warnings : []),
    ...(Array.isArray(ir.warnings) ? ir.warnings : []),
  ].map(String))]
  if (stats.sourceFiles === 0) warnings.push('没有可解析的源码文件；当前只展示文件清单和基础信息。')
  if (ir.truncated) warnings.push('项目超出分析预算，结果已截断；请查看跳过数量。')
  const rawFlows = clone(Array.isArray(result?.flows) ? result.flows : []).filter((flow) => {
    // Evidence/report scripts under docs are not product entry points; keep real
    // application flows even when a repository contains lots of review artifacts.
    const entry = String(flow?.entry?.fileId || '')
    return !(entry.startsWith('docs/') && /(^|\/)(evidence|reports?|baselines?|screens?)(\/|$)/i.test(entry))
  })
  const resolvedCalls = (Array.isArray(ir.calls) ? ir.calls : []).filter((call) => call.fromSymbolId && call.toSymbolId)
  const flows = rawFlows.map((flow) => {
    const steps = Array.isArray(flow.steps) ? flow.steps : []
    const positions = new Map()
    steps.forEach((step, index) => {
      if (step.symbolId && !positions.has(step.symbolId)) positions.set(step.symbolId, index)
    })
    return {
      ...flow,
      steps: steps.map((step, index) => {
        if (index === 0 || !step.symbolId) return { ...step, parentSymbolId: null }
        const callers = resolvedCalls
          .filter((call) => call.toSymbolId === step.symbolId && call.fromSymbolId !== step.symbolId && positions.has(call.fromSymbolId) && positions.get(call.fromSymbolId) < index)
          .map((call) => call.fromSymbolId)
          .sort((a, b) => positions.get(a) - positions.get(b))
        return { ...step, parentSymbolId: callers[0] ?? null }
      }),
    }
  })
  stats.flows = flows.length
  return {
    schemaVersion: 1,
    revision,
    generatedAt: analyzedAt,
    analyzer: { name: 'project-compass', version: '0.1.2', mode: 'static-in-memory' },
    project: { id: project.id, title: project.title, name: ir.name ?? project.title },
    stats,
    coverage: {
      analysis: 'static',
      llmCalls: 0,
      filesAnalyzed: Number(ir.budget?.filesAnalyzed ?? 0),
      filesSkipped: Number(ir.budget?.filesSkipped ?? 0),
      unresolvedCalls: stats.unresolvedCalls,
      parseErrors: Number(result?.stats?.parseErrors ?? 0),
      truncated: ir.truncated === true,
    },
    profile,
    modules,
    files,
    symbols: clone(Array.isArray(ir.symbols) ? ir.symbols : []).map((symbol) => ({
      id: symbol.id,
      name: symbol.name,
      kind: symbol.kind,
      moduleId: symbol.moduleId,
      fileId: symbol.fileId,
      line: symbol.line,
      endLine: symbol.endLine ?? null,
      exported: symbol.exported === true,
      signature: symbol.signature ?? '',
      doc: symbol.doc ?? null,
    })),
    graph,
    flows,
    warnings,
  }
}

function errorMessage(error) {
  if (!error) return '分析失败'
  const message = error instanceof Error ? error.message : String(error)
  if (/abort/i.test(message)) return '分析已取消'
  return message.length > 240 ? `${message.slice(0, 237)}…` : message
}

function containsQuery(parts, terms) {
  const haystack = parts.join(' ').toLocaleLowerCase()
  return terms.every((term) => haystack.includes(term))
}

export function createRepoWiki(config = {}) {
  const baseDir = path.resolve(config.baseDir || process.cwd())
  const configured = Array.isArray(config.projects) ? config.projects : []
  const records = new Map()
  let stopped = false
  for (const item of configured) {
    if (!item || !item.id) continue
    records.set(String(item.id), {
      project: {
        id: String(item.id),
        title: String(item.title || item.id),
        path: String(item.path || ''),
      },
      snapshot: null,
      snapshotRoot: null,
      revision: 0,
      job: null,
      progress: null,
      error: null,
      lastAttemptAt: null,
      tree: null,
    })
  }

  function recordOf(id) {
    const record = records.get(String(id ?? ''))
    if (!record) throw new Error('未登记的 RepoWiki 项目')
    return record
  }
  function registerProject(project) {
    if (!project?.id) return
    const id = String(project.id)
    const current = records.get(id)
    if (current) {
      current.project.title = String(project.title || current.project.title)
      if (current.snapshotRoot && path.resolve(baseDir, String(project.path || '')) !== path.resolve(baseDir, current.project.path)) {
        current.snapshot = null; current.snapshotRoot = null; current.tree = null; current.error = null
      }
      current.project.path = String(project.path || current.project.path)
      return
    }
    records.set(id, { project: { id, title: String(project.title || id), path: String(project.path || '') }, snapshot: null, snapshotRoot: null, revision: 0, job: null, progress: null, error: null, lastAttemptAt: null, tree: null })
  }

  function rootOf(record) {
    return path.resolve(baseDir, record.project.path)
  }

  function isStale(record) {
    if (!record.snapshot || !record.snapshotRoot) return false
    // A fingerprint-format upgrade is our change, not the user's: re-take the
    // baseline silently rather than showing "源码有更新" right after an update.
    if (record.treeVersion !== FINGERPRINT_VERSION || !record.tree) {
      try { record.tree = fingerprintTree(record.snapshotRoot); record.treeVersion = FINGERPRINT_VERSION } catch {}
      return false
    }
    return !sameTree(record.tree, fingerprintTree(record.snapshotRoot))
  }

  function stateOf(record, { includeSnapshot = false, checkStale = true } = {}) {
    const status = record.job ? 'analyzing' : record.snapshot ? 'ready' : record.error ? 'error' : 'idle'
    const summary = record.snapshot ? {
      modules: record.snapshot.stats.modules,
      files: record.snapshot.stats.files,
      sourceFiles: record.snapshot.stats.sourceFiles,
      symbols: record.snapshot.stats.symbols,
      flows: record.snapshot.flows.length,
    } : null
    const state = {
      project: { id: record.project.id, title: record.project.title },
      status,
      stale: checkStale ? isStale(record) : false,
      progress: record.progress ? { ...record.progress } : null,
      error: record.error,
      revision: record.revision,
      updatedAt: record.snapshot?.generatedAt ?? null,
      summary,
    }
    if (includeSnapshot) state.snapshot = record.snapshot
    return state
  }

  function runAnalysis(record) {
    if (record.job) return record.job.promise
    stopped = false
    const controller = new AbortController()
    const root = rootOf(record)
    const promise = (async () => {
      record.error = null
      record.lastAttemptAt = new Date().toISOString()
      record.progress = { phase: 'scan', done: 0, total: 1, message: '准备扫描项目' }
      try {
        const info = await stat(root).catch(() => null)
        if (!info || !info.isDirectory()) throw new Error('项目目录不存在或不是文件夹')
        const realRoot = await realpath(root)
        const cache = await createCache(realRoot, { enabled: false })
        const result = await analyzeProject(realRoot, {
          cache,
          signal: controller.signal,
          onProgress: (progress) => {
            if (record.job) record.progress = {
              phase: String(progress?.phase ?? 'analyze'),
              done: Number(progress?.done ?? 0),
              total: Number(progress?.total ?? 0),
              message: String(progress?.message ?? ''),
            }
          },
          scanOptions: { exclude: ANALYZER_EXCLUDES },
          budget: { maxTotalBytes: 256 * 1024 * 1024 },
        })
        if (controller.signal.aborted) throw new Error('分析已取消')
        const analyzedAt = new Date().toISOString()
        const snapshot = buildRepoSnapshot({
          project: { id: record.project.id, title: record.project.title },
          result: { ...result, ir: { ...result.ir, profileSummary: result.profile ?? result.ir?.profileSummary } },
          revision: record.revision + 1,
          analyzedAt,
        })
        record.snapshot = snapshot
        record.snapshotRoot = realRoot
        record.revision += 1
        record.tree = fingerprintTree(realRoot)
        record.treeVersion = FINGERPRINT_VERSION
        record.error = null
        return snapshot
      } catch (error) {
        record.error = errorMessage(error)
        throw new Error(record.error)
      } finally {
        record.job = null
        record.progress = null
      }
    })()
    record.job = { promise, controller }
    promise.catch(() => {})
    return promise
  }

  function ensureStarted(record) {
    if (!record.snapshot && !record.job && !record.error && !stopped) {
      void runAnalysis(record).catch(() => {})
    }
  }

  function list() {
    return [...records.values()].map((record) => {
      const state = stateOf(record, { checkStale: false })
      return {
        ...state,
        counts: record.snapshot ? { modules: record.snapshot.modules.length, flows: record.snapshot.flows.length, files: record.snapshot.files.length } : null,
      }
    })
  }

  function getState(id) {
    const record = recordOf(id)
    ensureStarted(record)
    return stateOf(record)
  }

  function getProject(id) {
    const record = recordOf(id)
    ensureStarted(record)
    return stateOf(record, { includeSnapshot: true })
  }

  async function analyze(id) {
    return runAnalysis(recordOf(id))
  }

  function refresh(id) {
    const record = recordOf(id)
    if (!record.job) void runAnalysis(record).catch(() => {})
    return stateOf(record)
  }

  async function getSource(id, fileId, options = {}) {
    const record = recordOf(id)
    const snapshot = record.snapshot
    if (!snapshot || !record.snapshotRoot) return null
    const file = snapshot.files.find((item) => item.id === fileId)
    if (!file) return null
    const target = path.resolve(record.snapshotRoot, fileId)
    const rel = path.relative(record.snapshotRoot, target)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null
    let realTarget
    try {
      const realRoot = await realpath(record.snapshotRoot)
      realTarget = await realpath(target)
      if (realRoot !== record.snapshotRoot || realTarget !== target) return null
    } catch {
      return null
    }
    const realRel = path.relative(record.snapshotRoot, realTarget)
    if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel)) return null
    let info
    try {
      info = await stat(realTarget)
    } catch {
      return null
    }
    if (!info.isFile() || info.size > MAX_SOURCE_BYTES) return null
    let content
    try {
      content = await readFile(realTarget, 'utf8')
    } catch {
      return null
    }
    if (content.includes('\u0000')) return null
    const allLines = content.replace(/\r\n/g, '\n').split('\n')
    const totalLines = allLines.length
    const requestedLine = Number.isFinite(Number(options.line)) ? Math.max(1, Math.trunc(Number(options.line))) : null
    const limit = Math.min(500, Math.max(20, Number.isFinite(Number(options.limit)) ? Math.trunc(Number(options.limit)) : 300))
    let start = Number.isFinite(Number(options.offset)) ? Math.max(0, Math.trunc(Number(options.offset))) : Math.max(0, (requestedLine ?? 1) - 16)
    if (start >= totalLines && totalLines > 0) start = Math.max(0, totalLines - limit)
    const selected = allLines.slice(start, start + limit)
    return {
      projectId: id,
      fileId,
      language: file.language,
      highlight: requestedLine,
      startLine: start + 1,
      endLine: start + selected.length,
      totalLines,
      hasMoreBefore: start > 0,
      hasMoreAfter: start + selected.length < totalLines,
      lines: selected.map((text, index) => ({ number: start + index + 1, text })),
    }
  }

  function search(query, limit = 30) {
    const raw = String(query ?? '').trim().toLocaleLowerCase()
    if (!raw) return []
    const terms = raw.split(/\s+/).filter(Boolean).slice(0, 8)
    const results = []
    const add = (item) => {
      if (results.length < limit) results.push(item)
    }
    for (const record of records.values()) {
      const snapshot = record.snapshot
      if (!snapshot) continue
      const projectTitle = record.project.title
      if (containsQuery([projectTitle, 'RepoWiki 项目'], terms)) {
        add({
          id: `project:${snapshot.project.id}`,
          type: 'project',
          projectId: snapshot.project.id,
          title: projectTitle,
          subtitle: 'RepoWiki · 项目总览',
          snippet: `${snapshot.stats.modules} 个模块 · ${snapshot.stats.sourceFiles} 个源码文件 · ${snapshot.flows.length} 条流程`,
          target: { view: 'overview', projectId: snapshot.project.id },
        })
      }
      for (const module of snapshot.modules) {
        if (containsQuery([module.name, module.dir, module.language, module.kind, ...module.files, ...module.notes], terms)) {
          add({
            id: `module:${snapshot.project.id}:${module.id}`,
            type: 'module',
            projectId: snapshot.project.id,
            title: module.name,
            subtitle: `${projectTitle} · 模块 · ${module.language}`,
            snippet: `${module.loc} 行 · ${module.files.length} 个文件 · ${module.symbolCount} 个符号`,
            target: { view: 'module', projectId: snapshot.project.id, moduleId: module.id },
          })
        }
        for (const symbol of module.symbols) {
          if (!containsQuery([symbol.name, symbol.signature ?? '', symbol.doc ?? ''], terms)) continue
          add({
            id: `symbol:${snapshot.project.id}:${symbol.id}`,
            type: 'symbol',
            projectId: snapshot.project.id,
            title: symbol.name,
            subtitle: `${projectTitle} · ${symbol.kind} · ${symbol.fileId}:${symbol.line}`,
            snippet: symbol.doc || symbol.signature || `${module.name} 中的符号`,
            target: { view: 'source', projectId: snapshot.project.id, fileId: symbol.fileId, line: symbol.line, moduleId: module.id },
          })
        }
      }
      for (const flow of snapshot.flows) {
        if (containsQuery([flow.name, flow.kind, ...flow.steps.map((step) => `${step.symbolName} ${step.fileId} ${step.via}`)], terms)) {
          add({
            id: `flow:${snapshot.project.id}:${flow.id}`,
            type: 'flow',
            projectId: snapshot.project.id,
            title: flow.name,
            subtitle: `${projectTitle} · 关键流程 · ${flow.confidence}`,
            snippet: flow.steps.map((step) => step.symbolName).filter(Boolean).slice(0, 6).join(' → '),
            target: { view: 'flow', projectId: snapshot.project.id, flowId: flow.id },
          })
        }
      }
      for (const file of snapshot.files) {
        if (!containsQuery([file.id, file.language, file.kind], terms)) continue
        add({
          id: `file:${snapshot.project.id}:${file.id}`,
          type: 'file',
          projectId: snapshot.project.id,
          title: file.id,
          subtitle: `${projectTitle} · 文件 · ${file.language}`,
          snippet: `${file.loc} 行 · 解析：${file.parse}`,
          target: { view: 'source', projectId: snapshot.project.id, fileId: file.id },
        })
      }
    }
    return results
  }

  function stop() {
    stopped = true
    for (const record of records.values()) {
      if (record.job) record.job.controller.abort()
    }
  }

  /** Forget a project's in-memory RepoWiki state after its data is deleted. */
  function forget(id) {
    const key = String(id ?? '')
    const record = records.get(key)
    if (!record) return false
    try { record.job?.controller?.abort?.() } catch {}
    records.delete(key)
    return true
  }

  function fingerprints(id) {
    const record = recordOf(id)
    if (!record.snapshot) return null
    try { return fingerprintTree(record.snapshotRoot) } catch { return { ...(record.tree || {}) } }
  }

  /**
   * Re-take the change baseline after 明白 itself writes into the project (the
   * managed reminder block). Without this, a map build makes the project look
   * edited by the user right after it finishes.
   */
  function refreshTree(id) {
    const record = records.get(String(id ?? ''))
    if (!record?.snapshotRoot) return false
    try { record.tree = fingerprintTree(record.snapshotRoot); record.treeVersion = FINGERPRINT_VERSION; return true } catch { return false }
  }

  return { list, getState, getProject, analyze, refresh, getSource, search, fingerprints, fingerprintVersion: () => FINGERPRINT_VERSION, refreshTree, registerProject, stop, forget }
}
