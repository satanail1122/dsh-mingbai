import React, { useEffect, useMemo, useRef, useState } from 'react'
import { GraphCanvas } from './graph.jsx'
import { AiWorkspace } from './ai-views.jsx'
import { PersonalProjectView } from './personal-views.jsx'
import { Icon, Spinner } from './icons.jsx'
import {
  ApiError,
  apiFetch,
  confidenceKey,
  copyText,
  flattenArticles,
  formatDate,
  kindLabelKey,
  riskLabelKey,
} from './utils.js'

// Technical views stay reachable but are visually de-emphasized for non-programmers.
const TECHNICAL_TABS = new Set(['overview', 'architecture', 'flows', 'ai-docs', 'cards', 'modules', 'files'])

function kindText(kind, t) {
  const key = kindLabelKey(kind)
  return key ? t(key) : kind || t('noData')
}

function riskText(risk, t) {
  return t(riskLabelKey(risk))
}

function StateBadge({ state, t }) {
  const status = state?.status || 'idle'
  const cls = status === 'error' ? 'is-error' : status === 'analyzing' ? 'is-running' : status === 'ready' ? 'is-ok' : ''
  return (
    <span className={`dsw-wiki-status ${cls}`}>
      {status === 'analyzing' ? <Spinner size={12} /> : <span className="dsw-wiki-status-dot" />}
      {t(status === 'analyzing' ? 'analyzedProgress' : status === 'ready' ? 'ready' : status === 'error' ? 'error' : 'idle')}
    </span>
  )
}

export function ProgressPanel({ state, t, onRetry }) {
  const progress = state?.progress
  const total = Number(progress?.total) || 0
  const done = Number(progress?.done) || 0
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null
  if (state?.status === 'error') {
    return (
      <div className="dsw-wiki-empty-card is-error" role="alert">
        <Icon name="warning" size={24} />
        <h2>{t('error')}</h2>
        <p>{state.error || t('loadProjectFailed')}</p>
        <button type="button" className="dsw-wiki-btn is-primary" onClick={onRetry}>{t('retry')}</button>
      </div>
    )
  }
  return (
    <div className="dsw-wiki-empty-card" role="status" aria-live="polite">
      <div className="dsw-wiki-progress-orb"><Spinner size={28} /></div>
      <h2>{t('analyzedProgress')}</h2>
      <p>{progress?.message || t('analyzingHint')}</p>
      <div className={`dsw-wiki-progress ${percent === null ? 'is-indeterminate' : ''}`} aria-label={t('analyzedProgress')}>
        <span style={percent === null ? undefined : { width: `${percent}%` }} />
      </div>
      <small>{percent === null ? t('analyzingHint') : `${percent}%`}</small>
    </div>
  )
}

function StatCard({ value, label, accent = false }) {
  return (
    <div className={`dsw-wiki-stat ${accent ? 'is-accent' : ''}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

function OverviewView({ snapshot, navigate, t, projectId }) {
  const { stats, profile, coverage } = snapshot
  const [showAllModules, setShowAllModules] = useState(false)
  const sortedModules = useMemo(() => {
    const weight = { source: 0, mixed: 1, test: 2, config: 3, docs: 4 }
    return [...snapshot.modules].sort((a, b) => (weight[a.kind] ?? 9) - (weight[b.kind] ?? 9) || b.loc - a.loc)
  }, [snapshot.modules])
  const shownModules = showAllModules ? sortedModules : sortedModules.slice(0, 8)
  const ecosystems = Array.isArray(profile.ecosystems) ? profile.ecosystems : []
  const commands = Array.isArray(profile.commands) ? profile.commands : []
  const entrypoints = Array.isArray(profile.entrypoints) ? profile.entrypoints : []
  const gaps = Array.isArray(profile.gaps) ? profile.gaps : []
  return (
    <div className="dsw-wiki-repo-page">
      <div className="dsw-wiki-page-kicker"><Icon name="spark" size={14} />{t('analysis')} · 项目地图</div>
      <h1 className="dsw-wiki-page-title">{snapshot.project.title || snapshot.project.name}</h1>
      <p className="dsw-wiki-page-lead">{t('staticNote')}</p>
      <div className="dsw-wiki-stats-grid">
        <StatCard value={stats.modules} label={t('statModules')} accent />
        <StatCard value={stats.sourceFiles} label={t('statSourceFiles')} />
        <StatCard value={stats.symbols} label={t('statSymbols')} />
        <StatCard value={stats.flows} label={t('statFlows')} />
        <StatCard value={stats.loc.toLocaleString()} label={t('statLoc')} />
        <StatCard value={stats.files} label={t('statFiles')} />
      </div>
      {snapshot.warnings.length > 0 && (
        <section className="dsw-wiki-notice is-warning">
          <h3><Icon name="warning" size={15} />{t('warningsTitle')}</h3>
          <p className="dsw-wiki-fineprint">这些是扫描项目时发现的事项（例如个别文件过大、TODO 较多、存在敏感文件），描述的是项目现状，不是明白缺文件或出错。</p>
          <details>
            <summary>展开 {snapshot.warnings.length} 条扫描提示（多数是超大文件只统计大小，不影响使用）</summary>
            <ul>{snapshot.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
          </details>
        </section>
      )}
      <div className="dsw-wiki-repo-columns">
        <section className="dsw-wiki-panel">
          <h2>{t('stackTitle')}</h2>
          <div className="dsw-wiki-chips">
            {profile.kinds?.map((kind) => <span className="dsw-wiki-chip" key={kind}>{kind}</span>)}
            {ecosystems.map((item, index) => (
              <span className="dsw-wiki-chip is-accent" key={index}>
                {item.name || item.kind}{item.version ? ` ${item.version}` : ''}
              </span>
            ))}
            {stats.languages.slice(0, 6).map((lang) => (
              <span className="dsw-wiki-chip" key={lang.name}>{lang.name} · {lang.files}</span>
            ))}
            {profile.kinds?.length === 0 && ecosystems.length === 0 && stats.languages.length === 0 && <span className="dsw-wiki-muted">{t('noData')}</span>}
          </div>
          {profile.gaps?.length > 0 && (
            <details className="dsw-wiki-gaps-details">
              <summary>{t('gapsTitle')}：{profile.gaps.length} 条维护建议（是项目本身可以补的配置，不是明白缺资料）</summary>
              <p className="dsw-wiki-fineprint">这些是给项目维护的建议（例如项目本身还没配 CI、lint 或类型检查），属于项目现状——<strong>不是明白缺资料</strong>，点「更新地图」也不会改变它们。</p>
              <ul className="dsw-wiki-gap-list">
                {profile.gaps.slice(0, 6).map((gap, index) => (
                  <li key={`${gap.id || index}`}>
                    <span className={`dsw-wiki-priority is-${String(gap.priority || '').toLowerCase()}`}>{gap.priority || '·'}</span>
                    <div><strong>{gap.title}</strong><p>{gap.detail}</p></div>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
        <section className="dsw-wiki-panel">
          <h2>{t('coverageTitle')}</h2>
          <dl className="dsw-wiki-coverage">
            <div><dt>{t('coverageAnalyzed')}</dt><dd>{coverage.filesAnalyzed}</dd></div>
            <div><dt>{t('coverageSkipped')}</dt><dd>{coverage.filesSkipped}</dd></div>
            <div><dt>{t('coverageUnresolved')}</dt><dd>{coverage.unresolvedCalls}</dd></div>
            <div><dt>{t('coverageParseErrors')}</dt><dd>{coverage.parseErrors}</dd></div>
          </dl>
          {coverage.truncated && <p className="dsw-wiki-inline-warning"><Icon name="warning" size={14} />{t('coverageTruncated')}</p>}
          <p className="dsw-wiki-fineprint">{t('staticNote')}</p>
        </section>
      </div>
      <div className="dsw-wiki-repo-columns">
        <section className="dsw-wiki-panel">
          <h2>{t('commandsTitle')}</h2>
          {commands.length ? (
            <ul className="dsw-wiki-evidence-list">
              {commands.map((command, index) => (
                <li key={index}>
                  <code>{Array.isArray(command.argv) ? command.argv.join(' ') : command.command || String(command)}</code>
                  <span>{command.preset || command.source || ''}</span>
                </li>
              ))}
            </ul>
          ) : <p className="dsw-wiki-muted">{t('noData')}</p>}
        </section>
        <section className="dsw-wiki-panel">
          <h2>{t('entrypointsTitle')}</h2>
          {entrypoints.length ? (
            <ul className="dsw-wiki-entrypoint-list">
              {entrypoints.slice(0, 8).map((entry, index) => (
                <li key={index}>
                  <button type="button" className="dsw-wiki-link-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'source', fileId: entry.path, line: 1 })}>
                    <Icon name="code" size={14} />{entry.path}
                  </button>
                  <span>{entry.kind} · {entry.evidence}</span>
                </li>
              ))}
            </ul>
          ) : <p className="dsw-wiki-muted">{t('noEntrypoints')}</p>}
        </section>
      </div>
      <section className="dsw-wiki-section">
        <div className="dsw-wiki-section-head">
          <h2>{t('moduleOverview')}</h2>
          {sortedModules.length > 8 && (
            <button type="button" className="dsw-wiki-link-btn" onClick={() => setShowAllModules((value) => !value)}>
              {showAllModules ? t('close') : t('viewAllModules')}
            </button>
          )}
        </div>
        <div className="dsw-wiki-module-grid">
          {shownModules.map((module) => (
            <button type="button" className="dsw-wiki-module-card" key={module.id} onClick={() => navigate({ kind: 'repo', projectId, page: 'module', moduleId: module.id })}>
              <div className="dsw-wiki-module-card-head">
                <span className={`dsw-wiki-kind-dot is-${module.kind}`} />
                <strong>{module.name}</strong>
                <span className={`dsw-wiki-risk is-${module.risk}`}>{riskText(module.risk, t)}</span>
              </div>
              <p>{module.dir === '.' ? '/' : module.dir}</p>
              <div className="dsw-wiki-module-card-meta">
                <span>{kindText(module.kind, t)} · {module.language}</span>
                <span>{module.files.length} {t('moduleFiles')} · {module.symbolCount} {t('moduleSymbols')}</span>
              </div>
            </button>
          ))}
        </div>
      </section>
      <p className="dsw-wiki-page-footer">{t('staticNote')}</p>
    </div>
  )
}

function ModulesView({ snapshot, navigate, t, projectId }) {
  const modules = snapshot.modules
  return (
    <div className="dsw-wiki-repo-page">
      <div className="dsw-wiki-page-kicker"><Icon name="grid" size={14} />明白 · 模块地图</div>
      <h1 className="dsw-wiki-page-title">{t('modules')}</h1>
      <p className="dsw-wiki-page-lead">{t('staticNote')}</p>
      {modules.length === 0 ? <div className="dsw-wiki-empty-inline"><Icon name="module" size={24} /><p>{t('emptyModules')}</p></div> : <div className="dsw-wiki-module-grid is-wide">
        {modules.map((module) => (
          <button type="button" className="dsw-wiki-module-card" key={module.id} onClick={() => navigate({ kind: 'repo', projectId, page: 'module', moduleId: module.id })}>
            <div className="dsw-wiki-module-card-head">
              <span className={`dsw-wiki-kind-dot is-${module.kind}`} />
              <strong>{module.name}</strong>
              <span className={`dsw-wiki-risk is-${module.risk}`}>{riskText(module.risk, t)}</span>
            </div>
            <p>{module.dir === '.' ? '/' : module.dir}</p>
            <div className="dsw-wiki-module-card-meta">
              <span>{kindText(module.kind, t)} · {module.language}</span>
              <span>{module.loc} LOC · {module.files.length} {t('moduleFiles')} · {module.symbolCount} {t('moduleSymbols')}</span>
            </div>
          </button>
        ))}
      </div>}
    </div>
  )
}

function ModuleView({ snapshot, route, navigate, t, projectId, index }) {
  const module = snapshot.modules.find((item) => item.id === route.moduleId)
  const related = useMemo(() => {
    const currentName = String(snapshot.modules.find((item) => item.id === route.moduleId)?.name || route.moduleId || '').toLocaleLowerCase()
    const sources = (index?.sources || []).filter((source) => source.section === 'codewiki' && source.projectId === projectId)
    const articles = []
    for (const source of sources) {
      for (const article of flattenArticles(source.tree)) articles.push({ ...article, sourceTitle: source.title })
    }
    const matched = currentName ? articles.filter((article) => `${article.title} ${article.relativePath || ''}`.toLocaleLowerCase().includes(currentName)) : []
    return (matched.length ? matched : articles.slice(0, 3)).slice(0, 6)
  }, [index, projectId, route.moduleId, snapshot.modules])
  if (!module) {
    return (
      <div className="dsw-wiki-repo-page">
        <div className="dsw-wiki-empty-card is-error"><Icon name="warning" size={24} /><h2>{t('loadFailed')}</h2><p>{route.moduleId}</p><button type="button" className="dsw-wiki-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'modules' })}>{t('backToProject')}</button></div>
      </div>
    )
  }
  const openSource = (fileId, line = 1) => navigate({ kind: 'repo', projectId, page: 'source', fileId, line, moduleId: module.id })
  return (
    <div className="dsw-wiki-repo-page">
      <div className="dsw-wiki-breadcrumb-row">
        <button type="button" className="dsw-wiki-link-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'architecture' })}><Icon name="arrowLeft" size={14} />{t('architecture')}</button>
        <span>/</span>
        <span>{t('module')}</span>
      </div>
      <div className="dsw-wiki-page-kicker"><span className={`dsw-wiki-kind-dot is-${module.kind}`} />{kindText(module.kind, t)} · {module.language}</div>
      <h1 className="dsw-wiki-page-title">{module.name}</h1>
      <div className="dsw-wiki-title-badges">
        <span className={`dsw-wiki-risk is-${module.risk}`}>{riskText(module.risk, t)}</span>
        <span className="dsw-wiki-chip">{module.dir === '.' ? '/' : module.dir}</span>
        <span className="dsw-wiki-chip">{module.language}</span>
      </div>
      <div className="dsw-wiki-summary-strip">
        <div><span>{t('moduleSummaryFiles')}</span><strong>{module.files.length}</strong></div>
        <div><span>{t('moduleSummaryLoc')}</span><strong>{module.loc.toLocaleString()}</strong></div>
        <div><span>{t('moduleSymbols')}</span><strong>{module.symbols.length}</strong></div>
        <div><span>{t('exportedSymbols')}</span><strong>{module.symbols.filter((symbol) => symbol.exported).length}</strong></div>
      </div>
      {module.notes?.length > 0 && (
        <section className="dsw-wiki-notice">
          <h3><Icon name="info" size={15} />{t('moduleNotes')}</h3>
          <ul>{module.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
        </section>
      )}
      <div className="dsw-wiki-repo-columns">
        <section className="dsw-wiki-panel">
          <h2>{t('moduleDependsOn')}</h2>
          {module.dependsOn?.length ? (
            <div className="dsw-wiki-link-chips">
              {module.dependsOn.map((id) => <button type="button" key={id} className="dsw-wiki-chip is-button" onClick={() => navigate({ kind: 'repo', projectId, page: 'module', moduleId: id })}>{id}</button>)}
            </div>
          ) : <p className="dsw-wiki-muted">{t('moduleNoDeps')}</p>}
          <h2 className="dsw-wiki-subheading">{t('moduleDependedBy')}</h2>
          {module.dependedOnBy?.length ? (
            <div className="dsw-wiki-link-chips">
              {module.dependedOnBy.map((id) => <button type="button" key={id} className="dsw-wiki-chip is-button" onClick={() => navigate({ kind: 'repo', projectId, page: 'module', moduleId: id })}>{id}</button>)}
            </div>
          ) : <p className="dsw-wiki-muted">{t('moduleNoDeps')}</p>}
        </section>
        <section className="dsw-wiki-panel">
          <h2>{t('moduleEntrypoints')}</h2>
          {module.entrypoints?.length ? (
            <ul className="dsw-wiki-file-list">
              {module.entrypoints.map((entry) => <li key={entry}><button type="button" className="dsw-wiki-link-btn" onClick={() => openSource(entry, 1)}><Icon name="target" size={14} />{entry}</button></li>)}
            </ul>
          ) : <p className="dsw-wiki-muted">{t('noEntrypoints')}</p>}
          <h2 className="dsw-wiki-subheading">{t('moduleRelated')}</h2>
          {related.length ? (
            <>
              <p className="dsw-wiki-fineprint">{t('moduleRelatedHint')}</p>
              <div className="dsw-wiki-link-chips">
                {related.map((article) => <button type="button" key={article.id} className="dsw-wiki-chip is-button" onClick={() => navigate({ kind: 'article', id: article.id })}><Icon name="book" size={12} />{article.title}</button>)}
              </div>
            </>
          ) : <p className="dsw-wiki-muted">{t('noData')}</p>}
        </section>
      </div>
      <section className="dsw-wiki-section">
        <h2>{t('moduleFiles')} <span className="dsw-wiki-count">{module.files.length}</span></h2>
        <div className="dsw-wiki-file-grid">
          {module.files.map((file) => (
            <button type="button" key={file} className="dsw-wiki-file-row" onClick={() => openSource(file, 1)}>
              <Icon name="file" size={16} />
              <span className="dsw-wiki-file-name">{file}</span>
              <Icon name="chevron" size={14} />
            </button>
          ))}
        </div>
      </section>
      <section className="dsw-wiki-section">
        <h2>{t('moduleSymbols')} <span className="dsw-wiki-count">{module.symbols.length}</span></h2>
        {module.symbols.length === 0 ? <p className="dsw-wiki-muted">{t('moduleNoSymbols')}</p> : (
          <div className="dsw-wiki-symbol-list">
            {module.symbols.map((symbol) => (
              <div className="dsw-wiki-symbol-row" key={symbol.id}>
                <div className="dsw-wiki-symbol-main">
                  <div>
                    <span className="dsw-wiki-symbol-kind">{symbol.kind}</span>
                    <code className="dsw-wiki-symbol-name">{symbol.name}{symbol.signature || ''}</code>
                    {symbol.exported && <span className="dsw-wiki-chip is-small">{t('exported')}</span>}
                  </div>
                  {symbol.doc && <p>{symbol.doc}</p>}
                </div>
                <button type="button" className="dsw-wiki-line-btn" onClick={() => openSource(symbol.fileId, symbol.line)}>
                  <Icon name="code" size={13} />{symbol.fileId}:{symbol.line}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function buildScopeGraph(snapshot, scope, focusModule) {
  const source = snapshot.graph?.[scope] || { nodes: [], edges: [], cycles: [] }
  const selectedModule = snapshot.modules.find((module) => module.id === focusModule)
  const allowed = scope === 'module' ? null : scope === 'file'
    ? new Set(selectedModule?.files || [])
    : new Set(selectedModule?.symbols?.map((symbol) => symbol.id) || [])
  const degree = new Map()
  for (const edge of source.edges) {
    degree.set(edge.from, (degree.get(edge.from) || 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) || 0) + 1)
  }
  let nodes = source.nodes.map((node) => ({ ...node, label: node.label || node.name || node.id }))
  if (allowed) nodes = nodes.filter((node) => allowed.has(node.id) || allowed.has(node.id.split('#')[0]))
  const total = nodes.length
  const cap = scope === 'module' ? 80 : 60
  if (nodes.length > cap) {
    nodes = [...nodes].sort((a, b) => (degree.get(b.id) || 0) - (degree.get(a.id) || 0)).slice(0, cap)
  }
  const ids = new Set(nodes.map((node) => node.id))
  const edges = source.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
  return { nodes, edges, cycles: source.cycles || [], total, omitted: Math.max(0, total - nodes.length) }
}

function ArchitectureView({ snapshot, navigate, t, projectId, initialModuleId }) {
  const [scope, setScope] = useState('module')
  const [focusModule, setFocusModule] = useState(initialModuleId || '')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [mode, setMode] = useState('graph')
  const inspectorRef = useRef(null)
  const candidates = useMemo(() => snapshot.modules
    .filter((module) => scope === 'module' || (scope === 'file' ? module.files.length : module.symbols.length))
    .sort((a, b) => {
      if (scope === 'file') {
        const weight = { source: 0, mixed: 1, test: 2, docs: 3, config: 4 }
        return (weight[a.kind] ?? 9) - (weight[b.kind] ?? 9) || b.files.length - a.files.length
      }
      if (scope === 'symbol') return b.symbols.length - a.symbols.length
      return 0
    }), [snapshot.modules, scope])
  const effectiveFocus = focusModule || candidates[0]?.id || snapshot.modules[0]?.id || ''
  const graph = useMemo(() => buildScopeGraph(snapshot, scope, scope === 'module' ? '' : effectiveFocus), [snapshot, scope, effectiveFocus])
  const visibleIds = useMemo(() => new Set(graph.nodes.map((node) => node.id)), [graph.nodes])
  const visibleCycles = useMemo(() => graph.cycles.filter((cycle) => Array.isArray(cycle) && cycle.length > 0 && cycle.every((id) => visibleIds.has(id))), [graph.cycles, visibleIds])
  useEffect(() => { setSelectedId(null) }, [scope, effectiveFocus])
  useEffect(() => {
    if (scope !== 'module' && !focusModule && candidates[0]) setFocusModule(candidates[0].id)
  }, [scope, focusModule, candidates])
  const selectedNode = graph.nodes.find((node) => node.id === selectedId) || null
  const normalized = query.trim().toLocaleLowerCase()
  const filteredNodes = normalized ? graph.nodes.filter((node) => String(node.label).toLocaleLowerCase().includes(normalized) || String(node.id).toLocaleLowerCase().includes(normalized)) : graph.nodes
  const selectedModuleForGraph = snapshot.modules.find((module) => module.id === selectedId)
  const selectedFileForGraph = snapshot.files.find((file) => file.id === selectedId)
  const selectedSymbolForGraph = snapshot.symbols.find((symbol) => symbol.id === selectedId)
  const selectNode = (id) => {
    setSelectedId(id)
    if (window.innerWidth < 1100) {
      window.setTimeout(() => inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60)
    }
  }
  const activate = (id) => {
    const node = graph.nodes.find((item) => item.id === id)
    if (!node) return
    if (scope === 'module') navigate({ kind: 'repo', projectId, page: 'module', moduleId: id })
    else if (scope === 'file') navigate({ kind: 'repo', projectId, page: 'source', fileId: id, line: 1 })
    else navigate({ kind: 'repo', projectId, page: 'source', fileId: node.fileId || snapshot.symbols.find((symbol) => symbol.id === id)?.fileId, line: node.line || snapshot.symbols.find((symbol) => symbol.id === id)?.line || 1 })
  }
  return (
    <div className="dsw-wiki-repo-page is-wide">
      <div className="dsw-wiki-page-kicker"><Icon name="map" size={14} />明白 · 架构地图</div>
      <h1 className="dsw-wiki-page-title">{t('architecture')}</h1>
      <p className="dsw-wiki-page-lead">{t('graphHint')}</p>
      <div className="dsw-wiki-map-controls">
        <div className="dsw-wiki-segmented" role="group" aria-label={t('scopeModule') + ' / ' + t('scopeFile') + ' / ' + t('scopeSymbol')}>
          {['module', 'file', 'symbol'].map((item) => (
            <button type="button" aria-pressed={scope === item} key={item} className={scope === item ? 'is-active' : ''} onClick={() => setScope(item)}>
              {t(item === 'module' ? 'scopeModule' : item === 'file' ? 'scopeFile' : 'scopeSymbol')}
            </button>
          ))}
        </div>
        {scope !== 'module' && (
          <label className="dsw-wiki-inline-field">
            <span>{t('focusModule')}</span>
            <select value={effectiveFocus} onChange={(event) => setFocusModule(event.target.value)}>
              {candidates.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
            </select>
          </label>
        )}
        <label className="dsw-wiki-search is-compact">
          <Icon name="search" size={14} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('mapSearch')} aria-label={t('mapSearch')} />
        </label>
        <div className="dsw-wiki-segmented is-icons" role="group" aria-label={t('graphView') + ' / ' + t('listView')}>
          <button type="button" aria-pressed={mode === 'graph'} className={mode === 'graph' ? 'is-active' : ''} onClick={() => setMode('graph')}><Icon name="map" size={14} />{t('graphView')}</button>
          <button type="button" aria-pressed={mode === 'list'} className={mode === 'list' ? 'is-active' : ''} onClick={() => setMode('list')}><Icon name="list" size={14} />{t('listView')}</button>
        </div>
      </div>
      {graph.omitted > 0 && <p className="dsw-wiki-inline-warning"><Icon name="warning" size={14} />{t('graphTruncated')} {graph.nodes.length}/{graph.total}</p>}
      {mode === 'graph' ? (
        <div className="dsw-wiki-map-layout">
          <div className="dsw-wiki-map-pane">
            <GraphCanvas nodes={graph.nodes} edges={graph.edges} selectedId={selectedId} onSelect={selectNode} query={query} t={t} />
            <div className="dsw-wiki-map-legend">
              <span><i className="dsw-wiki-legend-line" />{t('legendDependency')}</span>
              <span><i className="dsw-wiki-legend-line is-back" />{t('legendBack')}</span>
              <span className="dsw-wiki-map-count">{t('nodesShown')} {graph.nodes.length}</span>
            </div>
            {graph.edges.length === 0 && <p className="dsw-wiki-map-note">{t('graphNoEdges')}</p>}
            {visibleCycles.length > 0 && <p className="dsw-wiki-inline-warning"><Icon name="warning" size={14} />{t('cycles')} {visibleCycles.length}</p>}
          </div>
          <aside ref={inspectorRef} className="dsw-wiki-inspector">
            <h2>{t('inspectorTitle')}</h2>
            {!selectedNode ? <p className="dsw-wiki-muted">{t('inspectorEmpty')}</p> : (
              <div>
                <span className="dsw-wiki-chip is-accent">{t(scope === 'module' ? 'typeModule' : scope === 'file' ? 'typeFile' : 'typeSymbol')}</span>
                <h3>{selectedNode.label}</h3>
                {scope === 'module' && selectedModuleForGraph && (
                  <>
                    <p>{kindText(selectedModuleForGraph.kind, t)} · {selectedModuleForGraph.language}</p>
                    <dl className="dsw-wiki-kv">
                      <div><dt>{t('moduleSummaryFiles')}</dt><dd>{selectedModuleForGraph.files.length}</dd></div>
                      <div><dt>{t('moduleSymbols')}</dt><dd>{selectedModuleForGraph.symbolCount}</dd></div>
                      <div><dt>{t('statLoc')}</dt><dd>{selectedModuleForGraph.loc}</dd></div>
                      <div><dt>{t('risk')}</dt><dd>{riskText(selectedModuleForGraph.risk, t)}</dd></div>
                    </dl>
                    <button type="button" className="dsw-wiki-btn is-primary is-full" onClick={() => activate(selectedNode.id)}>{t('openModulePage')}<Icon name="arrowRight" size={14} /></button>
                  </>
                )}
                {scope === 'file' && selectedFileForGraph && (
                  <>
                    <p>{selectedFileForGraph.language} · {selectedFileForGraph.loc} {t('sourceLine')}</p>
                    <dl className="dsw-wiki-kv">
                      <div><dt>{t('module')}</dt><dd>{selectedFileForGraph.moduleId}</dd></div>
                      <div><dt>{t('parseMode')}</dt><dd>{selectedFileForGraph.parse}</dd></div>
                      <div><dt>{t('moduleSymbols')}</dt><dd>{selectedFileForGraph.symbolCount}</dd></div>
                    </dl>
                    <button type="button" className="dsw-wiki-btn is-primary is-full" onClick={() => activate(selectedNode.id)}>{t('openSource')}<Icon name="arrowRight" size={14} /></button>
                  </>
                )}
                {scope === 'symbol' && selectedSymbolForGraph && (
                  <>
                    <p>{kindText(selectedSymbolForGraph.kind, t)} · {selectedSymbolForGraph.exported ? t('exported') : t('internal')}</p>
                    {selectedSymbolForGraph.signature && <code className="dsw-wiki-inspector-signature">{selectedSymbolForGraph.name}{selectedSymbolForGraph.signature}</code>}
                    {selectedSymbolForGraph.doc && <p className="dsw-wiki-inspector-doc">{selectedSymbolForGraph.doc}</p>}
                    <dl className="dsw-wiki-kv">
                      <div><dt>{t('sourcePath')}</dt><dd>{selectedSymbolForGraph.fileId}:{selectedSymbolForGraph.line}</dd></div>
                    </dl>
                    <button type="button" className="dsw-wiki-btn is-primary is-full" onClick={() => activate(selectedNode.id)}>{t('openSource')}<Icon name="arrowRight" size={14} /></button>
                  </>
                )}
              </div>
            )}
          </aside>
        </div>
      ) : (
        <div className="dsw-wiki-table-wrap is-card">
          <table className="dsw-wiki-data-table">
            <thead><tr><th>{t('selectModule').replace('选择模块', '名称').replace('Select module', 'Name')}</th><th>{t('source')}</th><th>{t('evidence')}</th><th /></tr></thead>
            <tbody>
              {filteredNodes.map((node) => (
                <tr key={node.id}>
                  <td><strong>{node.label}</strong><div className="dsw-wiki-muted is-small">{node.id}</div></td>
                  <td>{node.kind || t(scope === 'module' ? 'typeModule' : scope === 'file' ? 'typeFile' : 'typeSymbol')}</td>
                  <td>{node.fileCount != null ? `${node.fileCount} ${t('moduleFiles')}` : node.loc != null ? `${node.loc} ${t('sourceLine')}` : node.risk ? riskText(node.risk, t) : '—'}</td>
                  <td><button type="button" className="dsw-wiki-link-btn" onClick={() => { setSelectedId(node.id); setMode('graph') }}><Icon name="map" size={13} />{t('showInMap')}</button><button type="button" className="dsw-wiki-link-btn" onClick={() => activate(node.id)}>{t('homeOpen')}<Icon name="arrowRight" size={13} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredNodes.length === 0 && <p className="dsw-wiki-empty-row">{normalized ? t('mapNoMatch') : t('graphEmpty')}</p>}
        </div>
      )}
    </div>
  )
}

function FlowsView({ snapshot, route, navigate, t, projectId }) {
  const flow = route.page === 'flow' ? snapshot.flows.find((item) => item.id === route.flowId) : null
  const symbolNames = useMemo(() => new Map((snapshot.symbols || []).map((symbol) => [symbol.id, symbol.name])), [snapshot.symbols])
  if (route.page === 'flow') {
    if (!flow) {
      return <div className="dsw-wiki-repo-page"><div className="dsw-wiki-empty-card is-error"><Icon name="warning" size={24} /><h2>{t('loadFailed')}</h2><p>{route.flowId}</p><button type="button" className="dsw-wiki-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'flows' })}>{t('allFlows')}</button></div></div>
    }
    return (
      <div className="dsw-wiki-repo-page">
        <div className="dsw-wiki-breadcrumb-row">
          <button type="button" className="dsw-wiki-link-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'flows' })}><Icon name="arrowLeft" size={14} />{t('allFlows')}</button>
        </div>
        <div className="dsw-wiki-page-kicker"><Icon name="flow" size={14} />明白 · 关键流程 · {flow.kind}</div>
        <h1 className="dsw-wiki-page-title">{flow.name}</h1>
        <div className="dsw-wiki-title-badges">
          <span className="dsw-wiki-chip is-accent">{t('flowConfidence')} · {t(confidenceKey(flow.confidence))}</span>
          <span className="dsw-wiki-chip">{flow.steps?.length || 0} {t('flowSteps')}</span>
        </div>
        <p className="dsw-wiki-page-lead">{t('flowsHint')} {t('flowReachableOrder')}。</p>
        {flow.steps?.length ? (
          <ol className="dsw-wiki-flow-timeline">
            {flow.steps.map((step, index) => (
              <li key={`${step.symbolId || step.fileId}-${index}`}>
                <span className="dsw-wiki-flow-index">{index + 1}</span>
                <div className="dsw-wiki-flow-card">
                  <div className="dsw-wiki-flow-card-head">
                    <div><span className="dsw-wiki-symbol-kind">{step.kind}</span><strong>{step.symbolName || step.fileId}</strong></div>
                    <button type="button" className="dsw-wiki-line-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'source', fileId: step.fileId, line: step.line, moduleId: route.moduleId })}><Icon name="code" size={13} />{step.fileId}:{step.line}</button>
                  </div>
                  {step.via && <p><span>{t('flowVia')} · </span>{step.via}</p>}
                  {index > 0 && (
                    <p className="dsw-wiki-flow-relation">
                      {step.parentSymbolId
                        ? `${t('calledBy')}: ${symbolNames.get(step.parentSymbolId) || step.parentSymbolId}`
                        : t('parentUnresolved')}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="dsw-wiki-muted">{t('flowNoSteps')}</p>}
        {flow.notes?.length > 0 && (
          <section className="dsw-wiki-notice is-warning">
            <h3><Icon name="warning" size={15} />{t('flowNotes')}</h3>
            <ul>{flow.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
          </section>
        )}
        <p className="dsw-wiki-fineprint"><Icon name="info" size={13} />{t('confidenceHint')}</p>
        {snapshot.coverage.unresolvedCalls > 0 && <p className="dsw-wiki-inline-warning"><Icon name="warning" size={14} />{t('projectUnresolved')}: {snapshot.coverage.unresolvedCalls}</p>}
      </div>
    )
  }
  return (
    <div className="dsw-wiki-repo-page">
      <div className="dsw-wiki-page-kicker"><Icon name="flow" size={14} />明白 · 关键流程</div>
      <h1 className="dsw-wiki-page-title">{t('flowsTitle')}</h1>
      <p className="dsw-wiki-page-lead">{t('flowsHint')}</p>
      {snapshot.flows.length === 0 ? <div className="dsw-wiki-empty-inline"><Icon name="flow" size={24} /><p>{t('flowNoFlows')}</p></div> : (
        <div className="dsw-wiki-flow-list">
          {snapshot.flows.map((flow) => (
            <button type="button" className="dsw-wiki-flow-list-card" key={flow.id} onClick={() => navigate({ kind: 'repo', projectId, page: 'flow', flowId: flow.id })}>
              <div className="dsw-wiki-flow-list-top">
                <span className="dsw-wiki-flow-icon"><Icon name="flow" size={18} /></span>
                <div><strong>{flow.name}</strong><p>{flow.kind} · {t('flowConfidence')} {t(confidenceKey(flow.confidence))}</p></div>
                <Icon name="chevron" size={16} />
              </div>
              <div className="dsw-wiki-flow-steps-preview" aria-label={t('flowReachableOrder')}>
                {(flow.steps || []).slice(0, 6).map((step, index) => (
                  <span key={index}>{index + 1}. {step.symbolName || step.fileId}</span>
                ))}
                {(flow.steps || []).length > 6 && <span className="dsw-wiki-muted">…</span>}
              </div>
              <span className="dsw-wiki-flow-count">{(flow.steps || []).length} {t('flowSteps')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function makeFileTree(files) {
  const root = { type: 'folder', name: '', path: '', children: [] }
  for (const file of files) {
    const parts = file.id.split('/')
    let current = root
    for (let i = 0; i < parts.length - 1; i += 1) {
      let folder = current.children.find((child) => child.type === 'folder' && child.name === parts[i])
      if (!folder) {
        folder = { type: 'folder', name: parts[i], path: parts.slice(0, i + 1).join('/'), children: [] }
        current.children.push(folder)
      }
      current = folder
    }
    current.children.push({ type: 'file', name: parts[parts.length - 1], file })
  }
  const sort = (node) => {
    node.children.sort((a, b) => (a.type !== b.type ? (a.type === 'folder' ? -1 : 1) : a.name.localeCompare(b.name)))
    for (const child of node.children) if (child.type === 'folder') sort(child)
  }
  sort(root)
  return root
}

function FileTree({ node, depth = 0, collapsed, toggle, onOpen, t }) {
  return (
    <ul className="dsw-wiki-tree" style={{ '--depth': depth }}>
      {node.children.map((child) => child.type === 'folder' ? (
        <li key={child.path}>
          <button type="button" className="dsw-wiki-tree-row is-folder" onClick={() => toggle(child.path)} aria-expanded={!collapsed.has(child.path)}>
            <Icon name="chevron" size={13} className={collapsed.has(child.path) ? '' : 'is-open'} />
            <Icon name="folder" size={15} />
            <span>{child.name}</span>
            <small>{child.children.length}</small>
          </button>
          {!collapsed.has(child.path) && <FileTree node={child} depth={depth + 1} collapsed={collapsed} toggle={toggle} onOpen={onOpen} t={t} />}
        </li>
      ) : (
        <li key={child.file.id}>
          <button type="button" className="dsw-wiki-tree-row is-file" onClick={() => onOpen(child.file.id)}>
            <span className="dsw-wiki-tree-spacer" />
            <Icon name="file" size={15} />
            <span>{child.name}</span>
            <small>{child.file.loc} {t('sourceLine')}</small>
          </button>
        </li>
      ))}
    </ul>
  )
}

function FilesView({ snapshot, navigate, t, projectId }) {
  const tree = useMemo(() => makeFileTree(snapshot.files), [snapshot.files])
  const [collapsed, setCollapsed] = useState(() => new Set())
  const [query, setQuery] = useState('')
  const toggle = (path) => setCollapsed((old) => {
    const next = new Set(old)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    return next
  })
  const normalized = query.trim().toLocaleLowerCase()
  const filtered = normalized ? snapshot.files.filter((file) => file.id.toLocaleLowerCase().includes(normalized)) : null
  const open = (fileId) => navigate({ kind: 'repo', projectId, page: 'source', fileId, line: 1 })
  return (
    <div className="dsw-wiki-repo-page">
      <div className="dsw-wiki-page-kicker"><Icon name="files" size={14} />明白 · 项目文件</div>
      <h1 className="dsw-wiki-page-title">{t('filesTitle')}</h1>
      <p className="dsw-wiki-page-lead">{t('filesHint')}</p>
      <label className="dsw-wiki-search is-panel">
        <Icon name="search" size={15} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('fileFilter')} aria-label={t('fileFilter')} />
      </label>
      <div className="dsw-wiki-file-tree-card">
        {snapshot.files.length === 0 ? <p className="dsw-wiki-empty-row">{t('emptyFiles')}</p> : filtered ? (
          filtered.length ? (
            <ul className="dsw-wiki-tree">
              {filtered.map((file) => (
                <li key={file.id}><button type="button" className="dsw-wiki-tree-row is-file" onClick={() => open(file.id)}><Icon name="file" size={15} /><span>{file.id}</span><small>{file.language} · {file.loc}</small></button></li>
              ))}
            </ul>
          ) : <p className="dsw-wiki-empty-row">{t('fileNoMatch')}</p>
        ) : <FileTree node={tree} collapsed={collapsed} toggle={toggle} onOpen={open} t={t} />}
      </div>
    </div>
  )
}

function SourceView({ snapshot, route, navigate, t, projectId, showToast }) {
  const [offset, setOffset] = useState(null)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const highlightRef = useRef(null)
  const line = Number(route.line) || undefined
  useEffect(() => {
    setOffset(null)
    setData(null)
    setError(null)
  }, [projectId, route.fileId, route.line])
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    const params = new URLSearchParams({ project: projectId, file: route.fileId || '', limit: '160' })
    if (offset === null && line) params.set('line', String(line))
    if (offset !== null) params.set('offset', String(offset))
    apiFetch(`/repowiki/source?${params.toString()}`, { signal: controller.signal })
      .then((result) => { if (!cancelled) { setData(result); setError(null) } })
      .catch((err) => { if (!cancelled && err.name !== 'AbortError') setError(err) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true; controller.abort() }
  }, [projectId, route.fileId, line, offset, snapshot.revision])
  useEffect(() => {
    if (data && highlightRef.current) highlightRef.current.scrollIntoView({ block: 'center' })
  }, [data])
  return (
    <div className="dsw-wiki-repo-page is-source">
      <div className="dsw-wiki-breadcrumb-row">
        <button type="button" className="dsw-wiki-link-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'files' })}><Icon name="arrowLeft" size={14} />{t('backToFiles')}</button>
        {route.moduleId && <><span>/</span><button type="button" className="dsw-wiki-link-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'module', moduleId: route.moduleId })}>{route.moduleId}</button></>}
      </div>
      <div className="dsw-wiki-page-kicker"><Icon name="code" size={14} />{t('sourceTitle')}</div>
      <div className="dsw-wiki-source-head">
        <div>
          <h1 className="dsw-wiki-page-title is-mono">{route.fileId}</h1>
          <p className="dsw-wiki-page-lead">{t('sourceHint')}</p>
        </div>
        <button type="button" className="dsw-wiki-btn" onClick={async () => {
          const ok = await copyText(route.fileId)
          showToast(ok ? t('pathCopied') : t('copyFailed'))
        }}>
          <Icon name="copy" size={14} />{t('copyPath')}
        </button>
      </div>
      {loading && !data ? <div className="dsw-wiki-loading-inline"><Spinner />{t('loading')}</div> : null}
      {error ? <div className="dsw-wiki-empty-inline is-error"><Icon name="warning" size={24} /><p>{error.status === 404 ? t('sourceMissing') : error.message}</p></div> : null}
      {data && (
        <>
          <div className="dsw-wiki-source-meta">
            <span>{t('linesRange')} {data.startLine}–{data.endLine} / {data.totalLines}</span>
            <span>{data.language}</span>
            {line && <span className="dsw-wiki-target-chip"><Icon name="target" size={12} />{t('targetLine')} {line}</span>}
            <div className="dsw-wiki-source-pager">
              <button type="button" className="dsw-wiki-btn is-small" disabled={!data.hasMoreBefore} onClick={() => setOffset(Math.max(0, data.startLine - 1 - 160))}>{t('previousPage')}</button>
              <button type="button" className="dsw-wiki-btn is-small" disabled={!data.hasMoreAfter} onClick={() => setOffset(data.endLine)}>{t('nextPage')}</button>
            </div>
          </div>
          <div className="dsw-wiki-source-view" role="region" aria-label={t('sourceTitle')}>
            {data.lines.map((row) => (
              <div key={row.number} ref={row.number === data.highlight ? highlightRef : undefined} className={`dsw-wiki-source-line ${row.number === data.highlight ? 'is-target' : ''}`}>
                <span className="dsw-wiki-line-no" aria-label={`${t('sourceLine')} ${row.number}`}>{row.number}</span>
                <code>{row.text || ' '}</code>
              </div>
            ))}
          </div>
          {data.highlight && <p className="dsw-wiki-fineprint"><Icon name="target" size={12} />{t('targetLine')} {data.highlight} · {route.fileId}</p>}
        </>
      )}
      {snapshot && !loading && !error && !data ? <p className="dsw-wiki-muted">{t('sourceMissing')}</p> : null}
    </div>
  )
}

export function RepoProjectView({ route, projectId, state, navigate, t, index, onRefresh, onEnsureRepo, showToast, pickDirectory, onProjectDeleted }) {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteChecked, setDeleteChecked] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  async function confirmDelete() {
    setDeleting(true); setDeleteError(null)
    try {
      await apiFetch('/library/action', { method: 'POST', body: JSON.stringify({ action: 'deleteProject', projectId, confirm: true }) })
      setDeleteOpen(false)
      showToast?.('已删除本项目的明白资料')
      await onProjectDeleted?.(projectId)
    } catch (error) { setDeleteError(error.message) } finally { setDeleting(false) }
  }
  const backBar = (
    <div className="dsw-wiki-repo-topbar dsw-wiki-repo-topbar-simple">
      <div>
        <button type="button" className="dsw-wiki-link-btn" onClick={() => navigate({ kind: 'home' })}><Icon name="arrowLeft" size={14} />全部项目</button>
        <div className="dsw-wiki-repo-title-line"><h1>{state?.project?.title || projectId}</h1>{state?.snapshot && <StateBadge state={state} t={t} />}</div>
      </div>
    </div>
  )
  const deleteDialog = deleteOpen && (
    <div className="dsw-ai-dialog-backdrop" role="presentation">
      <div className="dsw-ai-confirm" role="dialog" aria-modal="true" aria-labelledby="dsw-mb-delete-title-inline">
        <span className="dsw-ai-empty-art"><Icon name="warning" size={24} /></span>
        <h2 id="dsw-mb-delete-title-inline">删除「{state?.project?.title || projectId}」的明白资料？</h2>
        <p>将删除这个项目的：代码地图、AI 说明与知识卡片、我的说明书与笔记、语义索引缓存，以及写进项目里的「明白」提醒块。项目会从列表中移除。</p>
        <p><strong>不会删除你的项目源代码文件。</strong>删除后需要重新建图/生成才能恢复。</p>
        {deleteError && <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />{deleteError}</h3></div>}
        <label className="dsw-mb-delete-check"><input type="checkbox" checked={deleteChecked} onChange={(event) => setDeleteChecked(event.target.checked)} /><span>我明白：只清理明白的资料，源代码不动，但地图和说明需要重新生成</span></label>
        <div className="dsw-ai-dialog-actions">
          <button type="button" className="dsw-wiki-btn" disabled={deleting} onClick={() => setDeleteOpen(false)}>先不删</button>
          <button type="button" className="dsw-wiki-btn is-primary" disabled={!deleteChecked || deleting} onClick={confirmDelete}>{deleting ? <Spinner size={14} /> : <Icon name="close" size={14} />}确认删除明白资料</button>
        </div>
      </div>
    </div>
  )
  if (!state) {
    return <div className="dsw-wiki-loading-inline"><Spinner size={20} />{t('loading')}</div>
  }
  if (!state.snapshot) {
    return (
      <div className="dsw-wiki-repo-page">
        {backBar}
        <ProgressPanel state={state} t={t} onRetry={onRefresh} />
      </div>
    )
  }
  const snapshot = state.snapshot
  const page = route.page || 'mingbai'
  const TOP_TABS = [
    ['mingbai', '项目首页', 'spark'],
    ['owner-docs', '我的项目说明', 'book'],
    ['technical', '技术资料', 'code'],
    ['notes', '我的笔记', 'file'],
  ]
  const TECH_TABS = [
    ['ai-docs', 'aiDocs', 'spark'],
    ['cards', 'aiCards', 'layers'],
    ['overview', 'overview', 'home'],
    ['architecture', 'architecture', 'map'],
    ['flows', 'flows', 'flow'],
    ['modules', 'modules', 'grid'],
    ['files', 'files', 'file'],
  ]
  const TECH_PAGES = new Set(['ai-docs', 'cards', 'overview', 'architecture', 'flows', 'flow', 'modules', 'module', 'files', 'source'])
  const inTech = TECH_PAGES.has(page)
  const isActiveTop = (id) => id === 'technical' ? inTech : (id === 'owner-docs' ? page === 'owner-docs' : page === id)
  const isActiveTech = (id) => {
    if (id === 'flows') return page === 'flows' || page === 'flow'
    if (id === 'modules') return page === 'modules' || page === 'module'
    if (id === 'files') return page === 'files' || page === 'source'
    return page === id
  }
  return (
    <div className="dsw-wiki-repo-shell">
      <div className="dsw-wiki-repo-topbar">
        <div>
          <button type="button" className="dsw-wiki-link-btn" onClick={() => navigate({ kind: 'home' })}><Icon name="arrowLeft" size={14} />全部项目</button>
          <div className="dsw-wiki-repo-title-line"><h1>{snapshot.project.title}</h1><StateBadge state={state} t={t} /></div>
          <nav className="dsw-wiki-repo-tabs" aria-label={snapshot.project.title}>
            {TOP_TABS.map(([tabId, label, icon]) => (
              <button type="button" key={tabId} className={isActiveTop(tabId) ? 'is-active' : ''} onClick={() => navigate({ kind: 'repo', projectId, page: tabId === 'technical' ? 'ai-docs' : tabId })} aria-current={isActiveTop(tabId) ? 'page' : undefined}>
                <Icon name={icon} size={13} />{t(tabId === 'technical' ? 'technicalDocs' : label)}
              </button>
            ))}
          </nav>
          {inTech && (
            <nav className="dsw-wiki-repo-subtabs" aria-label={t('technicalDocs')}>
              {TECH_TABS.map(([tabId, label, icon]) => (
                <button type="button" key={tabId} className={isActiveTech(tabId) ? 'is-active' : ''} onClick={() => navigate({ kind: 'repo', projectId, page: tabId })} aria-current={isActiveTech(tabId) ? 'page' : undefined}>
                  <Icon name={icon} size={12} />{t(label)}
                </button>
              ))}
            </nav>
          )}
        </div>
        <div className="dsw-wiki-repo-updated">
          {state.updatedAt && <span>{t('updatedAt')} {formatDate(state.updatedAt)}</span>}
          <button type="button" className="dsw-wiki-btn is-small" onClick={onRefresh} disabled={state.status === 'analyzing'}><Icon name="refresh" size={13} className={state.status === 'analyzing' ? 'is-spinning' : ''} />{t('update')}</button>
          <button type="button" className="dsw-wiki-link-btn dsw-wiki-danger-link" onClick={() => { setDeleteChecked(false); setDeleteError(null); setDeleteOpen(true) }}>删除明白资料…</button>
        </div>
      </div>
      {state.stale && state.status !== 'analyzing' && (
        <div className="dsw-wiki-banner is-warning" role="status"><Icon name="warning" size={15} /><span>{t('stale')}</span><button type="button" className="dsw-wiki-link-btn" onClick={onRefresh}>{t('update')}</button></div>
      )}
      {state.status === 'analyzing' && (
        <div className="dsw-wiki-banner is-running" role="status"><Spinner size={14} /><span>{state.progress?.message || t('analyzedProgress')}</span><span>{state.progress?.total > 0 ? `${state.progress.done}/${state.progress.total}` : ''}</span></div>
      )}
      {state.error && state.status !== 'analyzing' && (
        <div className="dsw-wiki-banner is-error" role="alert"><Icon name="warning" size={15} /><span>{state.error}</span><button type="button" className="dsw-wiki-link-btn" onClick={onRefresh}>{t('retry')}</button></div>
      )}
      {(page === 'mingbai' || page === 'notes') && <PersonalProjectView key={`${projectId}:${page}`} projectId={projectId} mode={page} navigate={navigate} state={state} ensureRepo={() => onEnsureRepo?.(projectId)} refreshRepo={() => onRefresh?.()} showToast={showToast} pickDirectory={pickDirectory} />}
      {page === 'overview' && <OverviewView snapshot={snapshot} navigate={navigate} t={t} projectId={projectId} />}
      {page === 'architecture' && <ArchitectureView snapshot={snapshot} navigate={navigate} t={t} projectId={projectId} initialModuleId={route.moduleId} />}
      {page === 'modules' && <ModulesView snapshot={snapshot} navigate={navigate} t={t} projectId={projectId} />}
      {page === 'module' && <ModuleView snapshot={snapshot} route={route} navigate={navigate} t={t} projectId={projectId} index={index} />}
      {page === 'flows' && <FlowsView snapshot={snapshot} route={route} navigate={navigate} t={t} />}
      {page === 'flow' && <FlowsView snapshot={snapshot} route={route} navigate={navigate} t={t} />}
      {page === 'ai-docs' && <AiWorkspace key={`${projectId}:docs`} view="docs" projectId={projectId} state={state} navigate={navigate} t={t} showToast={showToast} />}
      {page === 'owner-docs' && <AiWorkspace key={`${projectId}:owner`} view="owner" projectId={projectId} state={state} navigate={navigate} t={t} showToast={showToast} />}
      {page === 'cards' && <AiWorkspace key={`${projectId}:cards`} view="cards" projectId={projectId} state={state} navigate={navigate} t={t} showToast={showToast} />}
      {page === 'files' && <FilesView snapshot={snapshot} navigate={navigate} t={t} projectId={projectId} />}
      {page === 'source' && <SourceView snapshot={snapshot} route={route} navigate={navigate} t={t} projectId={projectId} showToast={showToast} />}
      {deleteDialog}
    </div>
  )
}

export function RepoHomeSummary({ projects, repoMap, t, onOpen }) {
  if (!projects?.length) return <p className="dsw-wiki-muted">{t('homeNoProjects')}</p>
  return (
    <div className="dsw-wiki-home-projects">
      {projects.map((project) => {
        const loaded = repoMap[project.project.id]
        const state = loaded || project
        return (
          <button type="button" key={project.project.id} className="dsw-wiki-home-project" onClick={() => onOpen(project.project.id)}>
            <span className="dsw-wiki-home-project-icon"><Icon name="repo" size={17} /></span>
            <span className="dsw-wiki-home-project-text"><strong>{project.project.title}</strong><small>{state.status === 'ready' ? `${state.summary?.modules ?? state.counts?.modules ?? 0} ${t('homeCountModules')}` : t(state.status === 'analyzing' ? 'analyzedProgress' : state.status === 'error' ? 'error' : 'idle')}</small></span>
            <Icon name="arrowRight" size={15} />
          </button>
        )
      })}
    </div>
  )
}
