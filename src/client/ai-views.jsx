import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon, Spinner } from './icons.jsx'
import { renderMarkdown } from './markdown.js'
import { hydrateMermaidBlocks } from './mermaid-view.jsx'
import { apiFetch, copyText, formatDate } from './utils.js'

const PAGE_KINDS = { overview: '项目总览', architecture: '整体架构', workflow: '关键业务流程', module: '模块说明', 'owner-overview': '一分钟了解', 'owner-guide': '能做什么、怎么用', 'owner-changes': '想改效果会动哪里', 'owner-cautions': '需要留意的地方' }
const CARD_TYPES = { architecture: '架构决策', convention: '代码约定', 'tech-stack': '技术栈', 'setup-commands': '构建与命令', 'domain-rule': '业务规则', pitfall: '易错点' }
const CARD_ICONS = { architecture: 'grid', convention: 'check', 'tech-stack': 'layers', 'setup-commands': 'terminal', 'domain-rule': 'target', pitfall: 'warning' }

function action(projectId, body) {
  return apiFetch('/ai/action', { method: 'POST', body: JSON.stringify({ projectId, ...body }) })
}

function Citations({ citations, navigate, projectId, t, max = 8 }) {
  if (!citations?.length) return <p className="dsw-wiki-inline-warning"><Icon name="warning" size={14} />{t('aiNoCitations')}</p>
  return (
    <div className="dsw-ai-citations">
      <span>{t('aiSources')}</span>
      <div>
        {citations.slice(0, max).map((citation, index) => (
          <button type="button" key={`${citation.fileId}:${citation.lineStart}:${index}`} onClick={() => navigate({ kind: 'repo', projectId, page: 'source', fileId: citation.fileId, line: citation.lineStart })}>
            <Icon name="code" size={12} />{citation.fileId}:{citation.lineStart}–{citation.lineEnd}
          </button>
        ))}
      </div>
    </div>
  )
}

function GenerateDialog({ projectId, status, existing, mode, initialScope, audience, onClose, onStarted, t }) {
  const available = status?.availability
  const [language, setLanguage] = useState('zh')
  const [scope, setScope] = useState(initialScope || 'all')
  const [runMode, setRunMode] = useState(mode === 'update' ? 'update' : 'generate')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [selectedKey, setSelectedKey] = useState('')
  const strongEligible = audience === 'owner' && runMode === 'generate' && scope !== 'cards'
  const modelOptions = Array.isArray(status?.models) ? status.models : []
  const keyOf = (m) => `${m.provider || available?.provider || ''}::${m.id}`
  const selected = selectedKey ? modelOptions.find((m) => keyOf(m) === selectedKey) : null
  const strongActive = !selected && strongEligible && status?.strongRoute?.tier === 'strong'
  const effectiveModel = selected?.id || (strongActive ? status?.strongRoute?.model : available?.model)
  const effectiveProvider = selected?.provider || (strongActive ? status?.strongRoute?.provider : available?.provider)
  const groups = Array.isArray(status?.modelProviders) && status.modelProviders.length
    ? status.modelProviders
    : [{ provider: available?.provider || 'default', providerName: available?.provider || 'default', models: modelOptions }]
  const catalogErrors = Array.isArray(status?.catalogErrors) ? status.catalogErrors : []
  async function submit() {
    setBusy(true); setError(null)
    try {
      await action(projectId, { action: 'generate', mode: runMode, language, scope, audience, ...(selected ? { route: { provider: selected.provider, model: selected.id } } : {}) })
      onStarted()
      onClose()
    } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <div className="dsw-ai-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="dsw-ai-dialog" role="dialog" aria-modal="true" aria-labelledby="dsw-ai-dialog-title">
        <div className="dsw-ai-dialog-head"><div><span className="dsw-wiki-page-kicker"><Icon name="spark" size={14} />AI KNOWLEDGE</span><h2 id="dsw-ai-dialog-title">{runMode === 'update' ? t('aiUpdateTitle') : t('aiGenerateTitle')}</h2></div><button type="button" className="dsw-wiki-icon-btn" onClick={onClose} aria-label={t('close')}><Icon name="close" size={18} /></button></div>
        {available?.available !== false && effectiveModel ? (
          <div className="dsw-ai-model-card">
            <span className="dsw-ai-model-icon"><Icon name="spark" size={18} /></span>
            <div><strong>{effectiveModel}</strong><span>{effectiveProvider} · {selected ? t('aiModelSelected') : strongActive ? t('aiStrongHint') : t('aiViaDefault')}</span></div>
            <span className="dsw-wiki-status is-ok">{selected ? t('aiModelSelectedTag') : strongActive ? t('aiStrongTag') : t('ready')}</span>
          </div>
        ) : <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />{t('aiModelUnavailable')}</h3><p>{status?.availability?.reason || available?.reason || t('aiModelUnavailable')}</p></div>}
        <label className="dsw-ai-model-pick">
          <span>{t('aiModelPick')}</span>
          <select value={selectedKey} onChange={(event) => setSelectedKey(event.target.value)}>
            <option value="">{t('aiModelAuto')}</option>
            {groups.map((group) => (
              <optgroup key={group.provider} label={group.providerName || group.provider}>
                {(group.models || []).map((m) => <option key={`${group.provider}::${m.id}`} value={`${group.provider}::${m.id}`}>{m.label || m.name || m.id}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        {modelOptions.length === 0 && <p className="dsw-ai-model-empty">{t('aiModelListEmpty')}{catalogErrors[0]?.message ? `（${catalogErrors[0].provider}: ${catalogErrors[0].message}）` : ''}</p>}
        <div className="dsw-ai-form-grid">
          <fieldset>
            <legend>{t('aiScope')}</legend>
            {existing > 0 && <label><input type="radio" name="ai-mode" checked={runMode === 'update'} onChange={() => setRunMode('update')} /><span><strong>{t('aiModeUpdate')}</strong><small>{t('aiModeUpdateHint')}</small></span></label>}
            <label><input type="radio" name="ai-mode" checked={runMode === 'generate'} onChange={() => setRunMode('generate')} /><span><strong>{runMode === 'update' ? t('aiModeRegenerate') : t('aiModeGenerate')}</strong><small>{t('aiModeGenerateHint')}</small></span></label>
          </fieldset>
          <fieldset>
            <legend>{t('aiLanguage')}</legend>
            <div className="dsw-ai-radio-row"><label><input type="radio" checked={language === 'zh'} onChange={() => setLanguage('zh')} />简体中文</label><label><input type="radio" checked={language === 'en'} onChange={() => setLanguage('en')} />English</label></div>
          </fieldset>
          <fieldset>
            <legend>{t('aiContentScope')}</legend>
            <div className="dsw-ai-radio-row"><label><input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} />{t('aiBoth')}</label><label><input type="radio" checked={scope === 'pages'} onChange={() => setScope('pages')} />{t('aiDocs')}</label><label><input type="radio" checked={scope === 'cards'} onChange={() => setScope('cards')} />{t('aiCards')}</label></div>
          </fieldset>
        </div>
        <div className="dsw-ai-privacy"><Icon name="info" size={15} /><p>{t('aiPrivacyNotice')}</p></div>
        {error && <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />{error}</h3></div>}
        <div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={onClose}>{t('close')}</button><button type="button" className="dsw-wiki-btn is-primary" disabled={!available?.available || busy} onClick={submit}>{busy ? <Spinner size={14} /> : <Icon name="spark" size={14} />}{runMode === 'update' ? t('aiUpdateStart') : t('aiGenerateStart')}</button></div>
      </div>
    </div>
  )
}

function AiJobBar({ status, running, onControl, t }) {
  const job = status?.job
  if (!job) return null
  const pct = job.total > 0 ? Math.round((job.done / job.total) * 100) : 0
  return (
    <div className={`dsw-ai-jobbar is-${job.status}`} role="status" aria-live="polite">
      <span className="dsw-ai-jobbar-icon">{job.status === 'running' ? <Spinner size={17} /> : <Icon name={job.status === 'error' ? 'warning' : job.status === 'paused' ? 'info' : 'check'} size={17} />}</span>
      <div className="dsw-ai-jobbar-main">
        <div><strong>{job.message}</strong><span>{job.error || `${job.phase} · ${job.done}/${job.total}${job.model ? ` · ${job.model}` : ''}`}</span></div>
        <div className="dsw-wiki-progress"><span style={{ width: `${pct}%` }} /></div>
      </div>
      {job.status === 'running' && <div className="dsw-ai-jobbar-actions"><button type="button" className="dsw-wiki-btn is-small" onClick={() => onControl('pause')}>{t('aiPause')}</button><button type="button" className="dsw-wiki-btn is-small" onClick={() => onControl('cancel')}>{t('cancel')}</button></div>}
      {(job.status === 'paused' || job.status === 'error' || job.status === 'cancelled') && <div className="dsw-ai-jobbar-actions">{job.status === 'paused' && <button type="button" className="dsw-wiki-btn is-small is-primary" onClick={() => onControl('resume')}>{t('aiResume')}</button>}</div>}
    </div>
  )
}

export function AiWorkspace({ view, projectId, state, navigate, t, showToast }) {
  const isOwner = view === 'owner'
  const isCards = view === 'cards'
  const isDocs = !isCards
  const belongsToView = (page) => isCards ? false : isOwner ? String(page.kind).startsWith('owner-') : !String(page.kind).startsWith('owner-')
  const [status, setStatus] = useState(null)
  const [data, setData] = useState({ pages: [], cards: [], relations: [], proposals: [] })
  const [error, setError] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [planDialog, setPlanDialog] = useState(null)
  const [planYaml, setPlanYaml] = useState('')
  const [showRelations, setShowRelations] = useState(false)
  const [relForm, setRelForm] = useState({ fromModule: '', toModule: '', kind: 'depends_on', reason: '' })
  const [showProposals, setShowProposals] = useState(false)
  const [activePageId, setActivePageId] = useState(null)
  const [activeCardId, setActiveCardId] = useState(null)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [pendingEdit, setPendingEdit] = useState(false)
  const [importConfirm, setImportConfirm] = useState(false)
  const [restoreConfirm, setRestoreConfirm] = useState(null)
  const [exportConfirm, setExportConfirm] = useState(false)
  const alive = useRef(true)
  const idleSig = useRef('')
  const markdownRef = useRef(null)
  const load = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([apiFetch(`/ai/status?projectId=${encodeURIComponent(projectId)}`), apiFetch(`/ai/data?projectId=${encodeURIComponent(projectId)}`)])
      if (!alive.current) return
      setStatus(s); setData(d); setError(null)
      idleSig.current = `${s.updatedAt}|${s.pages}|${s.cards}|${s.job?.status}|${s.possibleStale}`
      const visiblePages = d.pages.filter(belongsToView)
      setActivePageId((old) => visiblePages.some((p) => p.id === old) ? old : visiblePages[0]?.id || null)
      setActiveCardId((old) => d.cards.some((c) => c.id === old) ? old : d.cards[0]?.id || null)
    } catch (err) { if (alive.current) setError(err.message) }
  }, [projectId])
  // Idle polling stays lightweight: fetch status only, pull full data on change.
  const pollIdle = useCallback(async () => {
    if (document.hidden) return
    try {
      const s = await apiFetch(`/ai/status?projectId=${encodeURIComponent(projectId)}`)
      if (!alive.current) return
      const sig = `${s.updatedAt}|${s.pages}|${s.cards}|${s.job?.status}|${s.possibleStale}`
      if (sig !== idleSig.current) { idleSig.current = sig; await load() } else setStatus(s)
    } catch {}
  }, [projectId, load])
  useEffect(() => {
    alive.current = true; void load()
    return () => { alive.current = false }
  }, [load])
  const running = status?.job?.status === 'running'
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => { if (!document.hidden) void load() }, 700)
    return () => clearInterval(timer)
  }, [running, load])
  useEffect(() => {
    if (running) return undefined
    const timer = setInterval(() => { void pollIdle() }, 10000)
    return () => clearInterval(timer)
  }, [running, pollIdle])
  useEffect(() => {
    if (status?.job && status.job.status !== 'running' && status.job.status !== 'paused') void load()
  }, [status?.job?.status])
  const control = async (verb) => { try { await action(projectId, { action: verb }); await load() } catch (err) { showToast(err.message) } }
  const docPages = data.pages.filter(belongsToView)
  const page = docPages.find((item) => item.id === activePageId) || null
  const card = data.cards.find((item) => item.id === activeCardId) || null
  const displayMarkdown = useMemo(() => {
    if (!page) return ''
    let markdown = String(page.markdown || '').trim()
    if (page.title) {
      const heading = markdown.match(/^#{1,3}\s+([^\n]+)\n+/)
      if (heading && heading[1].trim() === page.title.trim()) markdown = markdown.slice(heading[0].length).trim()
    }
    // The generated summary is displayed above the reader. Drop the identical
    // opening paragraph from the body so the article does not start twice.
    const parts = markdown.split(/\n\s*\n/)
    if (parts.length > 1 && !parts[0].trim().startsWith('#') && page.summary) {
      const plain = (text) => String(text || '').replace(/[*_`#>\[\]()]/g, '').replace(/\s+/g, '').replace(/[。.!！：:；;，,]/g, '')
      const first = plain(parts[0]); const summary = plain(page.summary)
      if (first && (first === summary || first.startsWith(summary) || summary.startsWith(first))) markdown = parts.slice(1).join('\n\n')
    }
    return markdown
  }, [page])
  const rendered = useMemo(() => page ? renderMarkdown({ markdown: displayMarkdown, links: [] }, { copyLabel: t('copyCode'), mermaidNote: '离线架构图 · 可点节点跳源码', imageUnavailable: t('imageUnavailable') }) : { html: '' }, [page, displayMarkdown, t])
  useEffect(() => {
    if (!markdownRef.current || !rendered.html) return
    void hydrateMermaidBlocks(markdownRef.current, { snapshot: state?.snapshot, projectId, navigate })
  }, [rendered.html, state?.snapshot, projectId, navigate])
  const orderedPages = useMemo(() => {
    const ids = new Set(docPages.map((p) => p.id))
    const roots = docPages.filter((p) => !p.parentId || !ids.has(p.parentId))
    const childrenMap = new Map()
    for (const p of docPages) {
      if (p.parentId && ids.has(p.parentId)) {
        if (!childrenMap.has(p.parentId)) childrenMap.set(p.parentId, [])
        childrenMap.get(p.parentId).push(p)
      }
    }
    const flat = []
    for (const r of roots) {
      flat.push({ page: r, depth: 0 })
      for (const c of childrenMap.get(r.id) || []) flat.push({ page: c, depth: 1 })
    }
    return flat
  }, [docPages])
  const pendingProposals = Array.isArray(data.proposals) ? data.proposals : []
  const relations = Array.isArray(data.relations) ? data.relations : []
  async function openPlanEditor() {
    try {
      const info = await action(projectId, { action: 'getPlan' })
      setPlanYaml(info.yaml || '')
      setPlanDialog(info)
    } catch (err) { showToast(err.message) }
  }
  async function savePlanNow() {
    try {
      await action(projectId, { action: 'savePlan', yaml: planYaml })
      setPlanDialog(null)
      showToast('已保存 Wiki 生成规划（mingbai.plan.yaml）')
    } catch (err) { showToast(err.message) }
  }
  async function resetGitBaseline() {
    try {
      await action(projectId, { action: 'resetBaseline' })
      await load()
      showToast('已将增量更新基线重设到当前 HEAD')
    } catch (err) { showToast(err.message) }
  }
  async function addRelationNow() {
    try {
      await action(projectId, { action: 'linkRelation', ...relForm })
      setRelForm({ fromModule: '', toModule: '', kind: 'depends_on', reason: '' })
      await load()
      showToast('已添加模块关系')
    } catch (err) { showToast(err.message) }
  }
  async function removeRelationNow(rel) {
    try {
      await action(projectId, { action: 'unlinkRelation', fromModule: rel.fromModule, toModule: rel.toModule, kind: rel.kind })
      await load()
      showToast('已移除模块关系')
    } catch (err) { showToast(err.message) }
  }
  async function handleProposal(proposalId, verb) {
    try {
      await action(projectId, { action: verb === 'approve' ? 'approveProposal' : 'rejectProposal', proposalId })
      await load()
      showToast(verb === 'approve' ? '已批准入库（保留版本历史）' : '已忽略该建议')
    } catch (err) { showToast(err.message) }
  }
  const filteredCards = data.cards.filter((item) => {
    if (typeFilter !== 'all' && item.type !== typeFilter) return false
    const q = query.trim().toLocaleLowerCase()
    return !q || `${item.title} ${item.summary} ${(item.tags || []).join(' ')}`.toLocaleLowerCase().includes(q)
  })
  const hasContent = isCards ? data.cards.length > 0 : docPages.length > 0
  const viewEmpty = !hasContent
  async function doExport() {
    setExportConfirm(false)
    try { const result = await action(projectId, { action: 'export' }); showToast(`${t('aiExported')} ${result.directory} · ${result.pages} ${t('aiPages')} · ${result.cards} ${t('aiCards')}`) }
    catch (err) { showToast(err.message) }
  }
  async function importNow() {
    setImportConfirm(false)
    try { await action(projectId, { action: 'import' }); await load(); showToast(t('aiImported')) }
    catch (err) { showToast(err.message) }
  }
  async function saveEdit() {
    if (!editing) return
    try {
      if (editing.kind === 'page') await action(projectId, { action: 'edit', kind: 'page', id: editing.id, patch: { title: editing.title, markdown: editing.markdown, summary: editing.summary } })
      else await action(projectId, { action: 'edit', kind: 'card', id: editing.id, patch: { title: editing.title, summary: editing.summary, type: editing.type, points: editing.points.split('\n').map((v) => v.trim()).filter(Boolean), tags: editing.tags.split(/[,，]/).map((v) => v.trim()).filter(Boolean) } })
      setEditing(null); await load(); showToast(t('aiSaved'))
    } catch (err) { showToast(err.message) }
  }
  function restore(kind, id) { setRestoreConfirm({ kind, id }) }
  async function doRestore() {
    const target = restoreConfirm
    setRestoreConfirm(null)
    if (!target) return
    try { await action(projectId, { action: 'restore', kind: target.kind, id: target.id, version: -1 }); await load(); showToast(t('aiRestored')) } catch (err) { showToast(err.message) }
  }
  async function copyCard(item) {
    const text = `# ${item.title}\n\n${item.summary}\n\n${(item.points || []).map((point) => `- ${point}`).join('\n')}\n\n${(item.citations || []).map((c) => `- ${c.fileId}:${c.lineStart}-${c.lineEnd}`).join('\n')}`
    showToast(await copyText(text) ? t('aiCopiedCard') : t('copyFailed'))
  }

  return (
    <div className="dsw-wiki-repo-page is-ai">
      <div className="dsw-ai-hero">
        <div>
          <div className="dsw-wiki-page-kicker"><Icon name="spark" size={14} />{isOwner ? '明白 · 给你的说明' : 'AI KNOWLEDGE'} · {isOwner ? '非程序员版' : isDocs ? t('aiDocs') : t('aiCards')}</div>
          <h1 className="dsw-wiki-page-title">{isCards ? t('aiCards') : isOwner ? (page?.title || t('aiOwnerDocs')) : (page?.title || t('aiDocs'))}</h1>
          <p className="dsw-wiki-page-lead">{isOwner ? t('aiOwnerLead') : isDocs ? t('aiDocsLead') : t('aiCardsLead')}</p>
        </div>
        <div className="dsw-ai-hero-actions">
          {pendingProposals.length > 0 && <button type="button" className="dsw-wiki-btn is-accent-pill" onClick={() => setShowProposals((v) => !v)}><Icon name="spark" size={14} />待审建议（{pendingProposals.length}）</button>}
          <button type="button" className="dsw-wiki-btn" onClick={() => void openPlanEditor()}><Icon name="file" size={14} />生成规划</button>
          <button type="button" className="dsw-wiki-btn" onClick={() => setShowRelations((v) => !v)}><Icon name="layers" size={14} />模块关系（{relations.length}）</button>
          {hasContent && <button type="button" className="dsw-wiki-btn" disabled={running} onClick={() => setExportConfirm(true)}><Icon name="download" size={14} />{t('aiExport')}</button>}
          <button type="button" className="dsw-wiki-btn" disabled={running} onClick={() => setImportConfirm(true)}><Icon name="upload" size={14} />{t('aiImport')}</button>
          {hasContent && <button type="button" className="dsw-wiki-btn is-primary" disabled={running} onClick={() => setDialog('update')}><Icon name="refresh" size={14} />{t('aiUpdate')}</button>}
          <button type="button" className={`dsw-wiki-btn${hasContent ? '' : ' is-primary'}`} disabled={running} onClick={() => setDialog(isCards ? 'cards' : 'pages')}><Icon name="spark" size={14} />{hasContent ? t('aiRegenerate') : isOwner ? t('aiOwnerGenerate') : t('aiGenerate')}</button>
        </div>
      </div>
      {error && <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />{error}</h3></div>}
      <AiJobBar status={status} running={running} onControl={control} t={t} />
      {status?.possibleStale && !running && <div className="dsw-wiki-banner is-warning" role="status"><Icon name="warning" size={15} /><span>{status?.git?.isGit && status.git.baselineCommit ? `Git 检测到 ${status.git.changedCount || 0} 个文件变更（落后 ${status.git.commitsBehind || 0} 次提交）：` : '项目文件有变化：'}预计影响 {status.stalePages} 篇说明、{status.staleCards} 条注意事项。你的目标、笔记和人工修订不会被覆盖。</span><button type="button" className="dsw-wiki-btn is-small" onClick={() => setDialog('update')}>精准增量更新</button>{status?.git?.isGit && <button type="button" className="dsw-wiki-btn is-small" onClick={() => void resetGitBaseline()}>重设基线到 HEAD</button>}</div>}
      {showProposals && (
        <section className="dsw-ai-drawer" aria-label="编程助手待审知识建议">
          <div className="dsw-ai-drawer-head"><strong>编程助手待审建议（{pendingProposals.length}）</strong><small>助手只提交草稿，需你批准后才会写入正式 Wiki 或知识卡片。</small><button type="button" className="dsw-wiki-icon-btn" onClick={() => setShowProposals(false)} aria-label="关闭"><Icon name="close" size={15} /></button></div>
          {pendingProposals.length === 0 ? <p className="dsw-wiki-muted">暂无待审建议。</p> : <div className="dsw-ai-proposal-list">{pendingProposals.map((prop) => (
            <article key={prop.id} className="dsw-ai-proposal-item">
              <div className="dsw-ai-proposal-top"><span className="dsw-ai-badge">{prop.targetKind === 'relation' ? '模块关系' : prop.targetKind === 'page_patch' ? '文档补丁' : (CARD_TYPES[prop.cardType] || '知识卡片')}</span><strong>{prop.title}</strong><small>{formatDate(prop.createdAt)}</small></div>
              <p>{prop.summary}</p>
              {prop.rationale && <p className="dsw-wiki-fineprint">理由：{prop.rationale}</p>}
              {prop.points?.length > 0 && <ul>{prop.points.map((pt, i) => <li key={i}>{pt}</li>)}</ul>}
              <Citations citations={prop.citations} navigate={navigate} projectId={projectId} t={t} max={6} />
              <div className="dsw-ai-proposal-actions">
                <button type="button" className="dsw-wiki-btn is-small is-primary" onClick={() => void handleProposal(prop.id, 'approve')}><Icon name="check" size={13} />批准入库</button>
                <button type="button" className="dsw-wiki-btn is-small" onClick={() => void handleProposal(prop.id, 'reject')}><Icon name="close" size={13} />忽略</button>
              </div>
            </article>
          ))}</div>}
        </section>
      )}
      {showRelations && (
        <section className="dsw-ai-drawer" aria-label="模块依赖与关联关系">
          <div className="dsw-ai-drawer-head"><strong>模块知识关系网（{relations.length}）</strong><small>由深度地图自动初始化，可手工补充业务关联与说明。</small><button type="button" className="dsw-wiki-icon-btn" onClick={() => setShowRelations(false)} aria-label="关闭"><Icon name="close" size={15} /></button></div>
          <div className="dsw-ai-rel-form">
            <input value={relForm.fromModule} onChange={(e) => setRelForm({ ...relForm, fromModule: e.target.value })} placeholder="源模块（如 src/api）" />
            <select value={relForm.kind} onChange={(e) => setRelForm({ ...relForm, kind: e.target.value })}><option value="depends_on">depends_on（依赖）</option><option value="related_to">related_to（关联）</option></select>
            <input value={relForm.toModule} onChange={(e) => setRelForm({ ...relForm, toModule: e.target.value })} placeholder="目标模块（如 lib/store）" />
            <input value={relForm.reason} onChange={(e) => setRelForm({ ...relForm, reason: e.target.value })} placeholder="说明（可选）" />
            <button type="button" className="dsw-wiki-btn is-small is-primary" disabled={!relForm.fromModule.trim() || !relForm.toModule.trim()} onClick={() => void addRelationNow()}>添加关系</button>
          </div>
          {relations.length > 0 && <ul className="dsw-ai-rel-list">{relations.map((r, i) => (
            <li key={`${r.fromModule}-${r.toModule}-${r.kind}-${i}`}><code>{r.fromModule}</code><span className="dsw-ai-badge">{r.kind}</span><code>{r.toModule}</code><small>{r.reason || ''}</small><button type="button" className="dsw-wiki-link-btn" onClick={() => void removeRelationNow(r)}>移除</button></li>
          ))}</ul>}
        </section>
      )}
      {status && !status.availability?.available && viewEmpty && (
        <div className="dsw-wiki-empty-inline"><Icon name="spark" size={24} /><div><strong>{t('aiModelUnavailable')}</strong><p>{status.availability?.reason}</p></div></div>
      )}
      {viewEmpty && status?.availability?.available && !running && (
        <div className="dsw-ai-empty">
          <div className="dsw-ai-empty-art"><Icon name="spark" size={28} /><span /><span /></div>
          <h2>{isCards ? t('aiEmptyCards') : isOwner ? t('aiOwnerEmpty') : t('aiEmptyDocs')}</h2>
          <p>{isOwner ? t('aiOwnerHint') : t('aiEmptyHint')}</p>
          <button type="button" className="dsw-wiki-btn is-primary" onClick={() => setDialog(isCards ? 'cards' : 'pages')}><Icon name="spark" size={15} />{isOwner ? t('aiOwnerGenerate') : t('aiGenerate')}</button>
        </div>
      )}
      {isDocs && docPages.length > 0 && (
        <div className="dsw-ai-doc-layout">
          <nav className="dsw-ai-doc-nav" aria-label={t('aiDocs')}>
            <span className="dsw-ai-nav-caption">{docPages.length} {t('aiPages')}</span>
            {orderedPages.map(({ page: item, depth }) => <button type="button" key={item.id} className={`${item.id === page?.id ? 'is-active' : ''} ${depth > 0 ? 'is-child' : ''}`.trim()} onClick={() => { setActivePageId(item.id); setEditing(null) }}><span><Icon name={item.kind === 'owner-overview' || item.kind === 'overview' ? 'home' : item.kind === 'owner-changes' ? 'target' : item.kind === 'owner-cautions' ? 'warning' : item.kind === 'owner-guide' ? 'book' : item.kind === 'architecture' ? 'layers' : item.kind === 'workflow' ? 'flow' : 'module'} size={15} /></span><div><strong>{item.title}</strong><small>{PAGE_KINDS[item.kind] || item.kind}{item.origin === 'manual' ? ' · 人工修订' : ''}</small></div></button>)}
          </nav>
          <article className="dsw-ai-doc-reader">
            {page && (!editing ? (
              <>
                <div className="dsw-ai-doc-meta"><span className="dsw-ai-badge"><Icon name="spark" size={12} />{page.origin === 'manual' ? t('aiManual') : t('aiGenerated')}</span><span>{page.model || ''}</span><span>{t('updatedAt')} {formatDate(page.updatedAt)}</span><span>{page.citations?.length || 0} {t('aiSources')}</span><div className="dsw-ai-doc-actions"><button type="button" className="dsw-wiki-btn is-small" onClick={() => setEditing({ kind: 'page', id: page.id, title: page.title, summary: page.summary || '', markdown: page.markdown })}><Icon name="file" size={13} />{t('edit')}</button><button type="button" className="dsw-wiki-btn is-small" onClick={() => restore('page', page.id)} disabled={!page.history?.length}><Icon name="refresh" size={13} />{t('aiRestoreVersion')}</button></div></div>
                {page.needsReview && <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />{t('aiNeedsReview')}</h3><p>{t('aiNoCitations')}</p></div>}
                {page.summary && <p className="dsw-ai-summary">{page.summary}</p>}
                <Citations citations={page.citations} navigate={navigate} projectId={projectId} t={t} max={16} />
                <div ref={markdownRef} className="dsw-wiki-markdown dsw-ai-markdown" dangerouslySetInnerHTML={{ __html: rendered.html }} />
              </>
            ) : (
              <div className="dsw-ai-editor"><div className="dsw-ai-editor-head"><div><span className="dsw-wiki-page-kicker">{t('aiEditingPage')}</span><strong>{page.title}</strong></div><div><button type="button" className="dsw-wiki-btn is-small" onClick={() => setEditing(null)}>{t('cancel')}</button><button type="button" className="dsw-wiki-btn is-small is-primary" onClick={() => setPendingEdit(true)}>{t('save')}</button></div></div><label>{t('aiTitle')}<input value={editing.title} onChange={(event) => setEditing({ ...editing, title: event.target.value })} /></label><label>{t('aiSummary')}<input value={editing.summary} onChange={(event) => setEditing({ ...editing, summary: event.target.value })} /></label><label>{t('aiBody')}<textarea value={editing.markdown} onChange={(event) => setEditing({ ...editing, markdown: event.target.value })} /></label><p className="dsw-wiki-fineprint">{t('aiManualProtection')}</p></div>
            ))}
          </article>
        </div>
      )}
      {view === 'cards' && data.cards.length > 0 && (
        <>
          <div className="dsw-ai-card-toolbar"><div className="dsw-wiki-search is-panel"><Icon name="search" size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('aiSearchCards')} /></div><div className="dsw-ai-type-filter"><button type="button" className={typeFilter === 'all' ? 'is-active' : ''} onClick={() => setTypeFilter('all')}>{t('all')}</button>{Object.entries(CARD_TYPES).map(([key, label]) => <button type="button" key={key} className={typeFilter === key ? 'is-active' : ''} onClick={() => setTypeFilter(key)}>{label}</button>)}</div></div>
          <div className="dsw-ai-cards-layout">
            <div className="dsw-ai-card-list">{filteredCards.map((item) => <button type="button" key={item.id} className={`dsw-ai-card is-${item.type} ${item.id === card?.id ? 'is-active' : ''}`} onClick={() => { setActiveCardId(item.id); setEditing(null) }}><span className="dsw-ai-card-icon"><Icon name={CARD_ICONS[item.type] || 'file'} size={17} /></span><div><small>{CARD_TYPES[item.type]} {item.origin === 'manual' ? `· ${t('aiManual')}` : ''}</small><strong>{item.title}</strong><p>{item.summary}</p><div>{(item.tags || []).slice(0, 3).map((tag) => <span key={tag}>#{tag}</span>)}</div></div></button>)}{!filteredCards.length && <p className="dsw-wiki-muted">{t('aiNoCardMatch')}</p>}</div>
            {card && <aside className="dsw-ai-card-detail">
              {!editing ? <>
                <div className="dsw-ai-card-detail-top"><span className={`dsw-ai-card-type is-${card.type}`}><Icon name={CARD_ICONS[card.type] || 'file'} size={14} />{CARD_TYPES[card.type]}</span><span className="dsw-ai-badge">{card.origin === 'manual' ? t('aiManual') : t('aiGenerated')}</span></div>
                <h2>{card.title}</h2><p className="dsw-ai-summary">{card.summary}</p>
                {card.needsReview && <p className="dsw-wiki-inline-warning"><Icon name="warning" size={14} />{t('aiNoCitations')}</p>}
                {card.points?.length > 0 && <ul className="dsw-ai-points">{card.points.map((point, index) => <li key={index}>{point}</li>)}</ul>}
                {(card.tags || []).length > 0 && <div className="dsw-ai-tags">{card.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
                <Citations citations={card.citations} navigate={navigate} projectId={projectId} t={t} max={12} />
                <div className="dsw-ai-card-detail-meta">{card.model || ''} · {formatDate(card.updatedAt)}</div>
                <div className="dsw-ai-detail-actions"><button type="button" className="dsw-wiki-btn is-small" onClick={() => copyCard(card)}><Icon name="copy" size={13} />{t('aiCopyCard')}</button><button type="button" className="dsw-wiki-btn is-small" onClick={() => setEditing({ kind: 'card', id: card.id, type: card.type, title: card.title, summary: card.summary, points: (card.points || []).join('\n'), tags: (card.tags || []).join(', ') })}><Icon name="file" size={13} />{t('edit')}</button><button type="button" className="dsw-wiki-btn is-small" onClick={() => restore('card', card.id)} disabled={!card.history?.length}><Icon name="refresh" size={13} />{t('aiRestoreVersion')}</button></div>
              </> : <div className="dsw-ai-editor"><div className="dsw-ai-editor-head"><div><span className="dsw-wiki-page-kicker">{t('aiEditingCard')}</span><strong>{card.title}</strong></div><div><button type="button" className="dsw-wiki-btn is-small" onClick={() => setEditing(null)}>{t('cancel')}</button><button type="button" className="dsw-wiki-btn is-small is-primary" onClick={() => setPendingEdit(true)}>{t('save')}</button></div></div><label>{t('aiCardType')}<select value={editing.type} onChange={(event) => setEditing({ ...editing, type: event.target.value })}>{Object.entries(CARD_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>{t('aiTitle')}<input value={editing.title} onChange={(event) => setEditing({ ...editing, title: event.target.value })} /></label><label>{t('aiSummary')}<textarea rows="3" value={editing.summary} onChange={(event) => setEditing({ ...editing, summary: event.target.value })} /></label><label>{t('aiPoints')}<textarea rows="5" value={editing.points} onChange={(event) => setEditing({ ...editing, points: event.target.value })} /></label><label>{t('aiTags')}<input value={editing.tags} onChange={(event) => setEditing({ ...editing, tags: event.target.value })} /></label><p className="dsw-wiki-fineprint">{t('aiManualProtection')}</p></div>}
            </aside>}
          </div>
        </>
      )}
      {dialog && <GenerateDialog projectId={projectId} status={status} existing={hasContent ? 1 : 0} mode={dialog} audience={isOwner ? 'owner' : 'agent'} initialScope={dialog === 'pages' || dialog === 'cards' ? dialog : (isCards ? 'cards' : 'pages')} onClose={() => setDialog(null)} onStarted={() => { void load() }} t={t} />}
      {pendingEdit && <div className="dsw-ai-dialog-backdrop" role="presentation"><div className="dsw-ai-confirm" role="dialog" aria-modal="true"><h2>确认保存这次修改？</h2><p>地图、地名、节点是只读的；说明/知识卡是「明白」整理的内容，阅读时不会改它。保存后这里会被你这次的文字替换（旧版本仍保留）。更推荐在编程助手里说“请帮我更新这份说明”，让助手代改。</p><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setPendingEdit(false)}>先不改</button><button type="button" className="dsw-wiki-btn is-primary" onClick={() => { setPendingEdit(false); void saveEdit() }}>确认保存</button></div></div></div>}
      {importConfirm && <div className="dsw-ai-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setImportConfirm(false) }}><div className="dsw-ai-confirm" role="dialog" aria-modal="true" aria-labelledby="dsw-ai-import-title"><span className="dsw-ai-empty-art"><Icon name="upload" size={24} /></span><h2 id="dsw-ai-import-title">{t('aiImportConfirmTitle')}</h2><p>{t('aiImportConfirmText')}</p><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setImportConfirm(false)}>{t('cancel')}</button><button type="button" className="dsw-wiki-btn is-primary" onClick={importNow}>{t('aiImportConfirm')}</button></div></div></div>}
      {restoreConfirm && <div className="dsw-ai-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRestoreConfirm(null) }}><div className="dsw-ai-confirm" role="dialog" aria-modal="true"><span className="dsw-ai-empty-art"><Icon name="refresh" size={24} /></span><h2>{t('aiRestoreConfirmTitle')}</h2><p>{t('aiRestoreConfirmText')}</p><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setRestoreConfirm(null)}>{t('cancel')}</button><button type="button" className="dsw-wiki-btn is-primary" onClick={doRestore}>{t('aiRestoreConfirm')}</button></div></div></div>}
      {exportConfirm && <div className="dsw-ai-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExportConfirm(false) }}><div className="dsw-ai-confirm" role="dialog" aria-modal="true"><span className="dsw-ai-empty-art"><Icon name="download" size={24} /></span><h2>{t('aiExportConfirmTitle')}</h2><p>{t('aiExportConfirmText')}</p><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setExportConfirm(false)}>{t('cancel')}</button><button type="button" className="dsw-wiki-btn is-primary" onClick={doExport}>{t('aiExportConfirm')}</button></div></div></div>}
      {planDialog && (
        <div className="dsw-ai-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPlanDialog(null) }}>
          <div className="dsw-ai-dialog" role="dialog" aria-modal="true">
            <div className="dsw-ai-dialog-head"><div><span className="dsw-wiki-page-kicker">MINGBAI.PLAN.YAML</span><h2>Wiki 生成规划与权威事实</h2></div><button type="button" className="dsw-wiki-icon-btn" onClick={() => setPlanDialog(null)} aria-label="关闭"><Icon name="close" size={18} /></button></div>
            <p className="dsw-wiki-fineprint">保存在插件本地数据目录（不会写进项目仓库）。支持指定 focusModules、canonicalFacts、ignorePaths、authoringNotes 与自定义 outline。</p>
            <textarea className="dsw-ai-plan-input" rows="14" value={planYaml} onChange={(e) => setPlanYaml(e.target.value)} />
            <div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setPlanDialog(null)}>取消</button><button type="button" className="dsw-wiki-btn is-primary" onClick={() => void savePlanNow()}>保存规划</button></div>
          </div>
        </div>
      )}
    </div>
  )
}
