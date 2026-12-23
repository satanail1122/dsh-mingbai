import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Icon, BookMark, Spinner } from './icons.jsx'
import { AddProjectButton, ProjectPicker } from './personal-views.jsx'
import { renderMarkdown } from './markdown.js'
import { RepoHomeSummary, RepoProjectView } from './repo-views.jsx'
import { ApiError, apiFetch, flattenArticles, formatDate } from './utils.js'

const STORAGE_KEY = 'dsh-workspace-wiki:v1'
const HOME = { kind: 'home' }

function readPreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function savePreferences(patch) {
  try {
    const old = readPreferences()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...old, ...patch }))
  } catch {}
}

function firstArticle(nodes) {
  return flattenArticles(nodes)[0] || null
}

function highlightText(text, query) {
  const value = String(text ?? '')
  const terms = String(query || '').trim().split(/\s+/).filter(Boolean)
  if (!terms.length) return value
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const parts = value.split(new RegExp(`(${escaped.join('|')})`, 'ig'))
  return parts.map((part, index) => index % 2 === 1 ? <mark key={index}>{part}</mark> : part)
}

function EmptyState({ icon = 'info', title, children, action }) {
  return (
    <div className="dsw-wiki-empty-card">
      <Icon name={icon} size={26} />
      <h2>{title}</h2>
      {children}
      {action}
    </div>
  )
}

function TreeNodeList({ nodes, depth = 0, collapsed, onToggle, navigate, route, t }) {
  return (
    <ul className="dsw-wiki-nav-tree" style={{ '--depth': depth }}>
      {(nodes || []).map((node) => {
        if (node.type === 'folder') {
          const isCollapsed = collapsed.has(node.id)
          return (
            <li key={node.id}>
              <button type="button" className="dsw-wiki-nav-row" onClick={() => onToggle(node.id)} aria-expanded={!isCollapsed}>
                <Icon name="chevron" size={13} className={isCollapsed ? '' : 'is-open'} />
                <Icon name="folder" size={15} />
                <span className="dsw-wiki-nav-label">{node.title}</span>
              </button>
              {!isCollapsed && <TreeNodeList nodes={node.children} depth={depth + 1} collapsed={collapsed} onToggle={onToggle} navigate={navigate} route={route} t={t} />}
            </li>
          )
        }
        const active = route.kind === 'article' && route.id === node.id
        return (
          <li key={node.id}>
            <button type="button" className={`dsw-wiki-nav-row is-article ${active ? 'is-active' : ''}`} onClick={() => navigate({ kind: 'article', id: node.id })} aria-current={active ? 'page' : undefined} title={node.relativePath || node.title}>
              <span className="dsw-wiki-nav-dot" />
              <span className="dsw-wiki-nav-label">{node.title}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function NavSectionHeader({ id, icon, title, count, collapsed, onToggle }) {
  const closed = collapsed.has(id)
  return (
    <button type="button" className="dsw-wiki-nav-section" onClick={() => onToggle(id)} aria-expanded={!closed}>
      <Icon name="chevron" size={13} className={closed ? '' : 'is-open'} />
      <Icon name={icon} size={15} />
      <span>{title}</span>
      {count != null && <small>{count}</small>}
    </button>
  )
}

function RepoProjectNav({ entry, data, route, navigate, collapsed, onToggle, t, onEnsure }) {
  const id = entry.project.id
  const snapshot = data?.snapshot
  const status = data?.status || entry.status || 'idle'
  const opened = !collapsed.has(`project:${id}`)
  const active = route.kind === 'repo' && route.projectId === id
  const pages = [
    ['mingbai', '项目首页'],
    ['notes', '我的笔记'],
    ['owner-docs', '我的项目说明'],
    ['overview', 'overview'],
    ['architecture', 'architecture'],
    ['flows', 'flows'],
    ['ai-docs', 'aiDocs'],
    ['cards', 'aiCards'],
    ['modules', 'modules'],
    ['files', 'files'],
  ]
  const isPageActive = (page) => {
    if (!active) return false
    if (page === 'flows') return route.page === 'flows' || route.page === 'flow'
    if (page === 'ai-docs') return route.page === 'ai-docs'
    if (page === 'cards') return route.page === 'cards'
    if (page === 'modules') return route.page === 'modules' || route.page === 'module'
    if (page === 'files') return route.page === 'files' || route.page === 'source'
    return route.page === page
  }
  const open = (page, extra = {}) => {
    onEnsure(id)
    navigate({ kind: 'repo', projectId: id, page, ...extra })
  }
  return (
    <div className="dsw-wiki-nav-project">
      <button type="button" className={`dsw-wiki-nav-project-head ${active ? 'is-active' : ''}`} onClick={() => { if (!opened) onToggle(`project:${id}`) }} aria-expanded={opened}>
        <Icon name="chevron" size={13} className={opened ? 'is-open' : ''} />
        <span className="dsw-wiki-project-glyph"><Icon name="repo" size={15} /></span>
        <span className="dsw-wiki-nav-label">{entry.project.title}</span>
        {status === 'analyzing' ? <Spinner size={12} /> : <span className={`dsw-wiki-mini-dot is-${status}`} />}
      </button>
      {opened && (
        <div className="dsw-wiki-nav-project-body">
          {pages.map(([page, label]) => (
            <button type="button" key={page} className={`dsw-wiki-nav-row is-page ${isPageActive(page) ? 'is-active' : ''}`} onClick={() => open(page)} aria-current={isPageActive(page) ? 'page' : undefined}>
              <Icon name={page === 'overview' ? 'home' : page === 'architecture' ? 'map' : page === 'flows' ? 'flow' : page === 'ai-docs' ? 'spark' : page === 'cards' ? 'layers' : page === 'modules' ? 'grid' : 'file'} size={14} />
              <span className="dsw-wiki-nav-label">{t(label === 'overview' ? 'overview' : label)}</span>
              {page === 'modules' && snapshot && <small>{snapshot.modules.length}</small>}
            </button>
          ))}
          {snapshot && snapshot.modules.length > 0 && (
            <div className="dsw-wiki-nav-modules">
              {snapshot.modules.map((module) => {
                const moduleActive = active && route.page === 'module' && route.moduleId === module.id
                return (
                  <button type="button" key={module.id} className={`dsw-wiki-nav-row is-module ${moduleActive ? 'is-active' : ''}`} onClick={() => open('module', { moduleId: module.id })} title={module.dir} aria-current={moduleActive ? 'page' : undefined}>
                    <span className={`dsw-wiki-kind-dot is-${module.kind}`} />
                    <span className="dsw-wiki-nav-label">{module.name}</span>
                  </button>
                )
              })}
            </div>
          )}
          {status === 'analyzing' && !snapshot && <p className="dsw-wiki-nav-progress"><Spinner size={12} />{t('analyzedProgress')}…</p>}
          {status === 'error' && !snapshot && <p className="dsw-wiki-nav-error">{data?.error || entry.error || t('error')}</p>}
        </div>
      )}
    </div>
  )
}

function Sidebar({
  index, repoMap, route, navigate, t, query, setQuery, searching, searchResults, searchError,
  collapsed, onToggle, mobileOpen, narrow, menuButtonRef, onClose, onEnsureRepo, onOpenSearchResult,
}) {
  const normalized = query.trim()
  const navRef = useRef(null)
  const searchInputRef = useRef(null)
  const scrollRef = useRef(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    if (narrow && !mobileOpen) {
      nav.setAttribute('inert', '')
      if (wasOpen.current) {
        wasOpen.current = false
        menuButtonRef?.current?.focus?.()
      }
    } else {
      nav.removeAttribute('inert')
      if (narrow && mobileOpen && !wasOpen.current) {
        wasOpen.current = true
        window.requestAnimationFrame(() => searchInputRef.current?.focus())
      }
    }
  }, [narrow, mobileOpen, menuButtonRef])
  useEffect(() => {
    if (normalized) return
    const scroller = scrollRef.current
    const active = scroller?.querySelector('.dsw-wiki-nav-row.is-active, .dsw-wiki-nav-project-head.is-active')
    if (active) active.scrollIntoView({ block: 'nearest' })
  }, [route, mobileOpen, normalized])
  return (
    <>
      {mobileOpen && <button type="button" className="dsw-wiki-nav-scrim" onClick={onClose} aria-label={t('close')} />}
      <aside ref={navRef} className={`dsw-wiki-nav ${mobileOpen ? 'is-open' : ''}`} aria-label={t('title')} aria-hidden={narrow && !mobileOpen ? 'true' : undefined}>
        <div className="dsw-wiki-nav-head">
          <label className="dsw-wiki-search">
            <Icon name="search" size={15} />
            <input ref={searchInputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('searchPlaceholder')} aria-label={t('searchPlaceholder')} autoComplete="off" spellCheck="false" />
            {query && <button type="button" className="dsw-wiki-search-clear" onClick={() => setQuery('')} aria-label={t('searchClear')} title={t('searchClear')}><Icon name="close" size={13} /></button>}
          </label>
          <button type="button" className="dsw-wiki-mobile-close" onClick={onClose} aria-label={t('close')}><Icon name="close" size={17} /></button>
        </div>
        <div ref={scrollRef} className="dsw-wiki-nav-scroll">
          {normalized ? (
            <div className="dsw-wiki-search-results">
              <div className="dsw-wiki-nav-caption">{t('searchResults')}{searching && <Spinner size={12} />}</div>
              {searchError && <p className="dsw-wiki-nav-error">{searchError}</p>}
              {!searching && !searchError && searchResults.length === 0 && (
                <div className="dsw-wiki-search-empty"><Icon name="search" size={20} /><strong>{t('searchNoResults')}</strong><p>{t('searchNoResultsHint')}</p></div>
              )}
              {searchResults.map((result) => {
                const typeKey = result.section === 'repowiki'
                  ? result.type === 'module' ? 'typeModule' : result.type === 'symbol' ? 'typeSymbol' : result.type === 'file' ? 'typeFile' : result.type === 'flow' ? 'typeFlow' : 'typeProject'
                  : result.section === 'codewiki' ? 'homeCode' : 'homeDocs'
                return (
                  <button type="button" key={result.id} className="dsw-wiki-search-hit" onClick={() => onOpenSearchResult(result)}>
                    <span className="dsw-wiki-search-hit-icon"><Icon name={result.section === 'repowiki' ? (result.type === 'symbol' ? 'code' : result.type === 'flow' ? 'flow' : result.type === 'module' ? 'module' : 'repo') : result.section === 'codewiki' ? 'book' : 'file'} size={15} /></span>
                    <span className="dsw-wiki-search-hit-main">
                      <span className="dsw-wiki-search-hit-top"><strong>{highlightText(result.title, normalized)}</strong><small>{t(typeKey)}</small></span>
                      <span className="dsw-wiki-search-hit-sub">{result.sourceTitle || result.subtitle}</span>
                      {result.snippet && <span className="dsw-wiki-search-hit-snippet">{highlightText(result.snippet, normalized)}</span>}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <>
              {!index && <div className="dsw-wiki-nav-placeholder"><Spinner size={14} />{t('loading')}</div>}
              {index?.sources?.map((source) => {
                const sectionId = `source:${source.id}`
                const closed = collapsed.has(sectionId)
                return (
                  <section className="dsw-wiki-nav-section-wrap" key={source.id}>
                    <NavSectionHeader id={sectionId} icon={source.section === 'codewiki' ? 'book' : 'file'} title={source.title} count={source.status === 'ready' ? source.count : '!'} collapsed={collapsed} onToggle={onToggle} />
                    {!closed && source.status === 'ready' && (
                      <TreeNodeList nodes={source.tree} collapsed={collapsed} onToggle={onToggle} navigate={navigate} route={route} t={t} />
                    )}
                    {!closed && source.status !== 'ready' && (
                      <div className={`dsw-wiki-nav-status is-${source.status}`}>
                        <Icon name="warning" size={13} /><span>{source.error || t('noData')}</span>
                      </div>
                    )}
                    {!closed && source.warnings?.map((warning, i) => <p key={i} className="dsw-wiki-nav-warning">{warning}</p>)}
                  </section>
                )
              })}
              <section className="dsw-wiki-nav-section-wrap">
                <div className="dsw-wiki-nav-section is-static"><span className="dsw-wiki-nav-section-glyph"><Icon name="map" size={15} /></span><span>{t('repoWiki')}</span><small>{index?.repoWiki?.projects?.length ?? 0}</small></div>
                <div className="dsw-wiki-nav-repos">
                  {(index?.repoWiki?.projects || []).map((entry) => (
                    <RepoProjectNav key={entry.project.id} entry={entry} data={repoMap[entry.project.id]} route={route} navigate={navigate} collapsed={collapsed} onToggle={onToggle} t={t} onEnsure={onEnsureRepo} />
                  ))}
                  {index && !(index.repoWiki?.projects || []).length && <p className="dsw-wiki-nav-progress">{t('homeNoProjects')}</p>}
                </div>
              </section>
            </>
          )}
        </div>
        <div className="dsw-wiki-nav-foot">
          <span className="dsw-wiki-readonly"><span className="dsw-wiki-live-dot" />{t('readonlyFoot')}</span>
        </div>
      </aside>
    </>
  )
}

function HomeView({ index, repoMap, navigate, ensureRepo, t, onAddProject, pickDirectory, showToast, onProjectDeleted }) {
  return (
    <ProjectPicker
      index={index}
      repoMap={repoMap}
      navigate={navigate}
      ensureRepo={ensureRepo}
      t={t}
      onAddProject={onAddProject}
      pickDirectory={pickDirectory}
      showToast={showToast}
      onProjectDeleted={onProjectDeleted}
    />
  )
}

function ArticleView({ route, navigate, t, localeVersion, refreshNonce, showToast, onMissing }) {
  const [article, setArticle] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [lightbox, setLightbox] = useState(null)
  const contentRef = useRef(null)
  const highlightTimer = useRef(null)
  const lightboxCloseRef = useRef(null)
  const lightboxTriggerRef = useRef(null)
  const closeLightbox = useCallback(() => {
    setLightbox(null)
    window.requestAnimationFrame(() => {
      try { lightboxTriggerRef.current?.focus?.() } catch {}
    })
  }, [])
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    apiFetch(`/article?id=${encodeURIComponent(route.id)}`, { signal: controller.signal })
      .then((data) => { if (!cancelled) { setArticle(data.article); setLoading(false) } })
      .catch((err) => {
        if (cancelled || err.name === 'AbortError') return
        setLoading(false)
        if (err.status === 404) {
          showToast(t('lastReadMissing'))
          onMissing()
        } else setError(err)
      })
    return () => { cancelled = true; controller.abort() }
  }, [route.id, refreshNonce])
  const rendered = useMemo(() => article ? renderMarkdown(article, {
    copyLabel: t('copyCode'),
    mermaidNote: t('mermaidSource'),
    imageUnavailable: t('imageUnavailable'),
    imagePreviewLabel: t('imagePreviewLabel'),
  }) : { html: '', headings: [] }, [article, t, localeVersion])
  const scrollToAnchor = useCallback((anchor, smooth = true) => {
    const root = contentRef.current
    if (!root || !anchor) return
    const target = root.querySelector(`[id="${String(anchor).replace(/["\\]/g, '\\$&')}"]`) || (anchor.startsWith('dsw-wiki') ? root.querySelector(`#${anchor}`) : null)
    if (target) target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  }, [])
  useEffect(() => {
    if (article && route.anchor) {
      const timer = setTimeout(() => scrollToAnchor(route.anchor, false), 80)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [article, route.anchor, scrollToAnchor])
  useEffect(() => {
    if (!lightbox) return undefined
    lightboxCloseRef.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); closeLightbox() }
      if (event.key === 'Tab') { event.preventDefault(); lightboxCloseRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox, closeLightbox])
  useEffect(() => () => clearTimeout(highlightTimer.current), [])
  if (loading && !article) {
    return <div className="dsw-wiki-loading-page"><Spinner size={22} /><span>{t('loading')}</span></div>
  }
  if (error) {
    return (
      <div className="dsw-wiki-repo-page">
        <EmptyState icon="warning" title={t('loadFailed')}>
          <p>{error.message}</p>
          <button type="button" className="dsw-wiki-btn is-primary" onClick={() => navigate(HOME)}>{t('overview')}</button>
        </EmptyState>
      </div>
    )
  }
  if (!article) return null
  const handleClick = async (event) => {
    const copyButton = event.target.closest('[data-wiki-copy]')
    if (copyButton) {
      const code = copyButton.closest('.dsw-wiki-code')?.querySelector('code')?.textContent || ''
      const ok = await (async () => {
        try { await navigator.clipboard.writeText(code); return true } catch { return false }
      })()
      if (ok) {
        const old = copyButton.textContent
        copyButton.textContent = t('copiedCode')
        copyButton.classList.add('is-copied')
        showToast(t('copiedCode'))
        clearTimeout(highlightTimer.current)
        highlightTimer.current = setTimeout(() => { copyButton.textContent = old; copyButton.classList.remove('is-copied') }, 1600)
      }
      return
    }
    const imageTrigger = event.target.closest('[data-wiki-image-button]') || event.target.closest('a[data-wiki-image-link]')
    const assetImage = event.target.closest('img[data-wiki-asset]')
    const triggerImage = assetImage || imageTrigger?.querySelector?.('img[data-wiki-asset]')
    if (triggerImage) {
      event.preventDefault()
      lightboxTriggerRef.current = imageTrigger || assetImage
      setLightbox({ url: triggerImage.dataset.wikiAsset, alt: triggerImage.alt || '' })
      return
    }
    const link = event.target.closest('a')
    if (!link) return
    const dataset = link.dataset
    if (dataset.wikiLink) {
      event.preventDefault()
      navigate({ kind: 'article', id: dataset.wikiLink, ...(dataset.anchor ? { anchor: dataset.anchor } : {}) })
    } else if (dataset.wikiAnchor) {
      event.preventDefault()
      scrollToAnchor(dataset.wikiAnchor)
    } else if (dataset.wikiImageLink) {
      event.preventDefault()
      lightboxTriggerRef.current = link
      setLightbox({ url: dataset.wikiImageLink, alt: link.textContent || '' })
    } else if (dataset.wikiUnavailable) {
      event.preventDefault()
      showToast(`${t('unavailableLink')}${dataset.wikiUnavailable}`)
    }
  }
  return (
    <article className="dsw-wiki-article" onClick={handleClick}>
      <div className="dsw-wiki-article-top">
        <div className="dsw-wiki-article-crumb">
          <span>{article.sourceTitle}</span>
          <Icon name="chevron" size={12} />
          <span className="dsw-wiki-crumb-path">{article.relativePath}</span>
        </div>
        <div className="dsw-wiki-article-meta">
          <span className={`dsw-wiki-kind-tag is-${article.section}`}><Icon name={article.section === 'codewiki' ? 'book' : 'file'} size={13} />{t(article.section === 'codewiki' ? 'codeWikiMeta' : 'documentMeta')}</span>
          <span>{t('updatedLabel')} {formatDate(article.updatedAt)}</span>
        </div>
      </div>
      <div ref={contentRef} className="dsw-wiki-markdown" dangerouslySetInnerHTML={{ __html: rendered.html }} />
      {lightbox && (
        <div className="dsw-wiki-lightbox" role="dialog" aria-modal="true" aria-label={t('imagePreview')} onClick={closeLightbox}>
          <button type="button" ref={lightboxCloseRef} className="dsw-wiki-lightbox-close" onClick={closeLightbox} aria-label={t('closePreview')}><Icon name="close" size={20} /></button>
          <figure onClick={(event) => event.stopPropagation()}>
            <img src={lightbox.url} alt={lightbox.alt} />
            <figcaption>{lightbox.alt || t('imagePreview')}</figcaption>
          </figure>
        </div>
      )}
    </article>
  )
}

export class WikiErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error) {
    return { error }
  }
  componentDidCatch(error) {
    try { console.error('[workspace-wiki] render error', error) } catch {}
  }
  render() {
    if (this.state.error) {
      return (
        <div className="dsw-wiki dsw-wiki-boundary">
          <div className="dsw-wiki-empty-card is-error">
            <Icon name="warning" size={28} />
            <h2>Wiki 页面遇到问题 / The Wiki view hit a problem</h2>
            <p>{String(this.state.error?.message || this.state.error)}</p>
            <button type="button" className="dsw-wiki-btn is-primary" onClick={() => this.setState({ error: null })}>重试 / Try again</button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export function WikiApp({ ctx, t, pickDirectory }) {
  const locale = ctx.locale
  const [localeTick, tick] = useReducer((value) => value + 1, 0)
  useEffect(() => locale.subscribe(() => tick()), [locale])
  const rootRef = useRef(null)
  const menuButtonRef = useRef(null)
  const aliveRef = useRef(true)
  const [narrow, setNarrow] = useState(false)
  const prefsRef = useRef(readPreferences())
  const [index, setIndex] = useState(null)
  const [indexError, setIndexError] = useState(null)
  const [history, setHistory] = useState({ stack: [HOME], index: 0 })
  const route = history.stack[history.index]
  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)
  const [collapsed, setCollapsed] = useState(() => new Set(Array.isArray(prefsRef.current.collapsed) ? prefsRef.current.collapsed : []))
  const [repoMap, setRepoMap] = useState({})
  const [mobileOpen, setMobileOpen] = useState(false)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [headerBusy, setHeaderBusy] = useState(false)
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const timers = useRef(new Map())
  const autoTried = useRef(new Set())
  const restored = useRef(false)
  const fetchRepoRef = useRef(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const measure = () => {
      const width = root.getBoundingClientRect().width
      if (width > 0) setNarrow(width <= 860)
    }
    measure()
    let observer
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(root)
    }
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  const showToast = useCallback((message) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3600)
  }, [])
  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      clearTimeout(toastTimer.current)
      for (const timer of timers.current.values()) clearTimeout(timer)
      timers.current.clear()
    }
  }, [])

  const loadIndex = useCallback(async () => {
    try {
      const data = await apiFetch('/index')
      setIndex(data)
      setIndexError(null)
      return data
    } catch (error) {
      setIndexError(error)
      return null
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    apiFetch('/index').then((data) => {
      if (cancelled) return
      setIndex(data)
      setIndexError(null)
    }).catch((error) => { if (!cancelled) setIndexError(error) })
    return () => { cancelled = true }
  }, [])

  const fetchRepo = useCallback(async (projectId) => {
    try {
      const data = await apiFetch(`/repowiki/snapshot?id=${encodeURIComponent(projectId)}`)
      if (!aliveRef.current) return
      setRepoMap((previous) => ({ ...previous, [projectId]: data }))
      const oldTimer = timers.current.get(projectId)
      if (oldTimer) clearTimeout(oldTimer)
      timers.current.delete(projectId)
      if (data.status === 'analyzing') {
        timers.current.set(projectId, setTimeout(() => fetchRepoRef.current?.(projectId), 650))
      } else if (data.status === 'ready' && data.stale) {
        const key = `${projectId}:${data.revision}`
        if (!autoTried.current.has(key)) {
          autoTried.current.add(key)
          apiFetch('/repowiki/refresh', { method: 'POST', body: JSON.stringify({ projectId }) }).catch(() => {})
          if (!aliveRef.current) return
          timers.current.set(projectId, setTimeout(() => fetchRepoRef.current?.(projectId), 360))
        }
      }
    } catch (error) {
      if (!aliveRef.current) return
      setRepoMap((previous) => ({
        ...previous,
        [projectId]: { ...(previous[projectId] || {}), project: previous[projectId]?.project || { id: projectId, title: projectId }, status: 'error', error: error.message },
      }))
    }
  }, [])
  fetchRepoRef.current = fetchRepo

  const ensureRepo = useCallback((projectId) => {
    if (!repoMap[projectId]) void fetchRepoRef.current?.(projectId)
  }, [repoMap])

  const triggerRepoRefresh = useCallback(async (projectId) => {
    try {
      const data = await apiFetch('/repowiki/refresh', { method: 'POST', body: JSON.stringify({ projectId }) })
      if (!aliveRef.current) return
      setRepoMap((previous) => ({ ...previous, [projectId]: { ...(previous[projectId] || {}), ...data } }))
      const old = timers.current.get(projectId)
      if (old) clearTimeout(old)
      timers.current.set(projectId, setTimeout(() => fetchRepoRef.current?.(projectId), 220))
    } catch (error) {
      showToast(error.message)
    }
  }, [showToast])

  const routeProjectId = route.kind === 'repo' ? route.projectId : null
  useEffect(() => {
    if (routeProjectId) ensureRepo(routeProjectId)
  }, [routeProjectId, ensureRepo])

  useEffect(() => {
    savePreferences({ last: route })
  }, [route])
  useEffect(() => {
    savePreferences({ collapsed: [...collapsed] })
  }, [collapsed])

  const navigate = useCallback((next, options = {}) => {
    setHistory((previous) => {
      if (options.replace) {
        const stack = [...previous.stack]
        stack[previous.index] = next
        return { stack, index: previous.index }
      }
      const stack = previous.stack.slice(0, previous.index + 1)
      stack.push(next)
      if (stack.length > 80) stack.shift()
      return { stack, index: stack.length - 1 }
    })
    if (next.kind === 'repo') {
      setCollapsed((old) => {
        const updated = new Set(old)
        for (const source of index?.sources || []) updated.add(`source:${source.id}`)
        return updated
      })
    } else if (next.kind === 'article') {
      const owner = (index?.sources || []).find((source) => flattenArticles(source.tree).some((article) => article.id === next.id))
      if (owner) {
        setCollapsed((old) => {
          if (!old.has(`source:${owner.id}`)) return old
          const updated = new Set(old)
          updated.delete(`source:${owner.id}`)
          return updated
        })
      }
    }
    setQuery('')
    if (!narrow) setMobileOpen(false)
    else if (next.kind === 'repo' || next.kind === 'article') setMobileOpen(false)
  }, [index, narrow])
  const goBack = useCallback(() => setHistory((previous) => previous.index > 0 ? { ...previous, index: previous.index - 1 } : previous), [])
  const goForward = useCallback(() => setHistory((previous) => previous.index < previous.stack.length - 1 ? { ...previous, index: previous.index + 1 } : previous), [])
  const onToggle = useCallback((id) => setCollapsed((old) => {
    const next = new Set(old)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  }), [])

  useEffect(() => {
    const onKey = (event) => {
      const target = event.target
      const editing = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      if (!editing && event.altKey && event.key === 'ArrowLeft') { event.preventDefault(); goBack() }
      if (!editing && event.altKey && event.key === 'ArrowRight') { event.preventDefault(); goForward() }
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goBack, goForward])

  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setSearchResults([])
      setSearching(false)
      setSearchError(null)
      return undefined
    }
    const controller = new AbortController()
    setSearching(true)
    setSearchError(null)
    const timer = setTimeout(() => {
      apiFetch(`/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((data) => { setSearchResults(data.results || []); setSearching(false) })
        .catch((error) => { if (error.name !== 'AbortError') { setSearchError(error.message); setSearching(false) } })
    }, 220)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, index?.revision])

  const onOpenSearchResult = useCallback((result) => {
    if (result.section === 'repowiki' && result.target) {
      ensureRepo(result.projectId)
      const { view, ...rest } = result.target
      navigate({ kind: 'repo', ...rest, page: view || 'overview' })
    } else navigate({ kind: 'article', id: result.id })
  }, [ensureRepo, navigate])

  const onHeaderRefresh = useCallback(async () => {
    if (route.kind === 'repo') {
      await triggerRepoRefresh(route.projectId)
      return
    }
    setHeaderBusy(true)
    try {
      const data = await loadIndex()
      if (data) setRefreshNonce((value) => value + 1)
    } finally {
      setHeaderBusy(false)
    }
  }, [route, triggerRepoRefresh, loadIndex])

  const projectList = index?.repoWiki?.projects || []
  const projectCount = projectList.length
  const countLabel = `${projectCount} 个项目`

  const activeProjectState = route.kind === 'repo' ? repoMap[route.projectId] : null
  const switchProject = (value) => {
    if (!value) { navigate(HOME); return }
    ensureRepo(value)
    navigate({ kind: 'repo', projectId: value, page: 'mingbai' })
  }
  const mainContent = !index && !indexError ? (
    <div className="dsw-wiki-loading-page"><Spinner size={22} /><span>{t('loading')}</span></div>
  ) : route.kind === 'home' ? (
    <HomeView index={index} repoMap={repoMap} navigate={navigate} ensureRepo={ensureRepo} t={t} pickDirectory={pickDirectory} showToast={showToast} onProjectDeleted={async (id) => { setRepoMap((previous) => { const next = { ...previous }; delete next[id]; return next }); await loadIndex(); navigate(HOME) }} onAddProject={async (project) => { await loadIndex(); ensureRepo(project.id); navigate({ kind: 'repo', projectId: project.id, page: 'mingbai' }) }} />
  ) : route.kind === 'article' ? (
    <ArticleView route={route} navigate={navigate} t={t} localeVersion={localeTick} refreshNonce={refreshNonce} showToast={showToast} onMissing={() => navigate(HOME, { replace: true })} />
  ) : (
    <RepoProjectView route={route} projectId={route.projectId} state={activeProjectState} navigate={navigate} t={t} index={index} onRefresh={() => triggerRepoRefresh(route.projectId)} onEnsureRepo={ensureRepo} showToast={showToast} pickDirectory={pickDirectory} onSwitchProject={switchProject} projectList={projectList} onProjectDeleted={async (id) => { setRepoMap((previous) => { const next = { ...previous }; delete next[id]; return next }); await loadIndex(); navigate(HOME) }} />
  )

  return (
    <div ref={rootRef} className="dsw-wiki">
      <header className="dsw-wiki-header">
        <button type="button" className="dsw-wiki-brand" onClick={() => navigate(HOME)} aria-label={t('title')}>
          <BookMark size={32} />
          <div className="dsw-wiki-brand-text"><strong>{t('title')}</strong><span>{countLabel}</span></div>
        </button>
        <label className="dsw-wiki-project-switch" title={t('projectSwitch')}>
          <span>{t('projectSwitch')}</span>
          <select value={route.kind === 'repo' ? route.projectId : ''} onChange={(event) => switchProject(event.target.value)} aria-label={t('projectSwitch')}>
            <option value="">{t('projectSwitchAll')}</option>
            {projectList.map((entry) => (
              <option key={entry.project.id} value={entry.project.id}>{entry.project.title}</option>
            ))}
          </select>
        </label>
        <div className="dsw-wiki-header-actions">
          <div className="dsw-wiki-history-buttons">
            <button type="button" className="dsw-wiki-icon-btn" onClick={goBack} disabled={history.index === 0} title={t('back')} aria-label={t('back')}><Icon name="arrowLeft" size={17} /></button>
            <button type="button" className="dsw-wiki-icon-btn" onClick={goForward} disabled={history.index >= history.stack.length - 1} title={t('forward')} aria-label={t('forward')}><Icon name="arrowRight" size={17} /></button>
          </div>
          {route.kind === 'home' && <button type="button" className="dsw-wiki-btn" onClick={onHeaderRefresh} disabled={headerBusy}>
            <Icon name="refresh" size={14} className={headerBusy ? 'is-spinning' : ''} />{t('refresh')}
          </button>}
        </div>
      </header>
      <div className="dsw-wiki-body dsw-wiki-body-solo">
        <main className="dsw-wiki-main" id="dsw-wiki-main">
          {indexError && !index ? (
            <div className="dsw-wiki-repo-page"><EmptyState icon="warning" title={t('loadFailed')}><p>{indexError.message}</p><button type="button" className="dsw-wiki-btn is-primary" onClick={() => loadIndex()}>{t('retry')}</button></EmptyState></div>
          ) : mainContent}
        </main>
      </div>
      {toast && <div className="dsw-wiki-toast" role="status" aria-live="polite"><Icon name="info" size={15} /><span>{toast}</span><button type="button" onClick={() => setToast(null)} aria-label={t('dismiss')}><Icon name="close" size={13} /></button></div>}
    </div>
  )
}
