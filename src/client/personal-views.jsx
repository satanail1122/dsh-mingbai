import React, { useEffect, useRef, useState } from 'react'
import { Icon, Spinner } from './icons.jsx'
import { apiFetch, copyText, folderNameFromPath, formatDate } from './utils.js'
import { MapMaintenance } from './map-views.jsx'

async function libAction(body) { return apiFetch('/library/action', { method: 'POST', body: JSON.stringify(body) }) }

export function AddProjectButton({ onAdded, pickDirectory }) {
  const [open, setOpen] = useState(false)
  const [path, setPath] = useState('')
  const [title, setTitle] = useState('')
  const [intent, setIntent] = useState('')
  const [goal, setGoal] = useState('')
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [autoName, setAutoName] = useState('')
  const [error, setError] = useState(null)
  async function chooseFolder() {
    if (picking) return
    setError(null)
    if (typeof pickDirectory !== 'function') { setError('当前环境暂时不能打开文件夹选择器，请在 DSH 桌面版中再试。'); return }
    setPicking(true)
    try {
      const picked = await pickDirectory()
      if (!picked) return
      const name = folderNameFromPath(picked) || '我的项目'
      setPath(picked)
      setTitle((old) => (!old || old === autoName ? name : old))
      setAutoName(name)
    } catch (err) {
      setError(`没能打开或使用文件夹选择器，请再试一次。${err?.message ? `（${err.message}）` : ''}`)
    } finally { setPicking(false) }
  }
  async function submit() {
    setBusy(true); setError(null)
    try {
      const res = await libAction({ action: 'addProject', path, title, profile: { intent, goal } })
      const p = res.project
      setOpen(false); setPath(''); setTitle(''); setIntent(''); setGoal(''); setAutoName('')
      await onAdded(p)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <>
      <button type="button" className="dsw-mb-add-button" onClick={() => setOpen(true)}><Icon name="spark" size={16} />添加项目</button>
      {open && <div className="dsw-ai-dialog-backdrop" role="presentation"><div className="dsw-ai-dialog dsw-mb-dialog" role="dialog" aria-modal="true" aria-label="添加项目">
        <div className="dsw-ai-dialog-head"><div><span className="dsw-wiki-page-kicker">开始一个新项目</span><h2>把你的项目文件夹交给「明白」</h2></div><button type="button" className="dsw-wiki-icon-btn" onClick={() => setOpen(false)} aria-label="关闭"><Icon name="close" size={18} /></button></div>
        <p className="dsw-mb-dialog-lead">不用改配置、不用写代码、不用填路径。点下面的按钮，在电脑弹出的窗口里选中项目文件夹，再点「打开」。如果还没想好怎么描述，可以留空，生成时它自己会先看。</p>
        <div className="dsw-mb-field"><span>项目文件夹</span><div className={`dsw-mb-folder-picker${path ? ' is-selected' : ''}`}><button type="button" onClick={chooseFolder} disabled={picking} autoFocus><span className="dsw-mb-folder-icon"><Icon name={path ? 'folder' : 'search'} size={20} /></span><span className="dsw-mb-folder-text">{picking ? <><strong>请在弹出的窗口里选择文件夹…</strong><small>如果窗口被遮住，请看一下程序坞或桌面</small></> : path ? <><strong>{folderNameFromPath(path) || '已选择文件夹'}</strong><small title={path}>{path}</small></> : <><strong>点击选择项目文件夹</strong><small>会在电脑上打开文件夹选择窗口，选好点「打开」</small></>}</span>{path && !picking && <span className="dsw-mb-folder-change">重新选择…</span>}</button></div></div>
        <label className="dsw-mb-field"><span>给它起个你认得的小名（可选）</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：我的记账小工具" /></label>
        <label className="dsw-mb-field"><span>它是做什么的 / 最后想做成什么效果（可选，大白话就行）</span><textarea rows="3" value={intent} onChange={(e) => setIntent(e.target.value)} placeholder="例如：帮我记录每天花了什么，月底一眼能看出钱花去哪了" /></label>
        <label className="dsw-mb-field"><span>现在最想做好哪件事（可选）</span><input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="例如：先把导出的账单做得好看、好读" /></label>
        {error && <div className="dsw-wiki-notice is-warning" role="alert"><h3><Icon name="warning" size={15} />{error}</h3></div>}
        <p className="dsw-wiki-fineprint"><Icon name="info" size={13} />项目只在本机登记；不会写你的代码，不会上传整库，也不要求 Git 提交。</p>
        <div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setOpen(false)}>先不添加</button><button type="button" className="dsw-wiki-btn is-primary" disabled={busy || picking || !path.trim()} onClick={submit}>{busy ? <Spinner size={14} /> : <Icon name="check" size={14} />}添加并进入我的项目</button></div>
      </div></div>}
    </>
  )
}

const STATUS_LABEL = { ready: '资料已就绪', analyzing: '正在准备资料…', error: '读取失败', idle: '还没准备资料' }

export function ProjectPicker({ index, repoMap, navigate, ensureRepo, t, onAddProject, pickDirectory, showToast, onProjectDeleted }) {
  const [library, setLibrary] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleteChecked, setDeleteChecked] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => {
    let alive = true
    apiFetch('/library').then((r) => { if (alive) setLibrary(r.projects || []) }).catch(() => {})
    return () => { alive = false }
  }, [index?.revision])
  const fromIndex = (index?.repoWiki?.projects || []).map((entry) => ({ id: entry.project.id, title: entry.project.title, entry }))
  const infoById = new Map((library || []).map((p) => [p.id, p]))
  const seen = new Set()
  const projects = []
  for (const item of fromIndex) { seen.add(item.id); projects.push({ ...item, info: infoById.get(item.id) }) }
  for (const p of library || []) if (!seen.has(p.id)) projects.push({ id: p.id, title: p.title, info: p, entry: null })
  const stateOf = (item) => repoMap[item.id] || item.entry || null
  function open(item) { ensureRepo(item.id); navigate({ kind: 'repo', projectId: item.id, page: 'mingbai' }) }
  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true); setError(null)
    try {
      await libAction({ action: 'deleteProject', projectId: pendingDelete.id, confirm: true })
      setLibrary((list) => (list || []).filter((p) => p.id !== pendingDelete.id))
      showToast(`已删除「${pendingDelete.title}」的明白资料`)
      const id = pendingDelete.id
      setPendingDelete(null); setDeleteChecked(false)
      await onProjectDeleted?.(id)
    } catch (err) { setError(err.message) } finally { setDeleting(false) }
  }
  return (
    <div className="dsw-wiki-home dsw-mb-picker">
      <div className="dsw-mb-picker-head">
        <div>
          <span className="dsw-wiki-page-kicker"><Icon name="spark" size={14} />明白 · 选择项目</span>
          <h1>先选一个项目</h1>
          <p>每个项目的地图、说明和笔记互不打扰；选好后再看它自己的文档和 wiki。</p>
        </div>
        <AddProjectButton onAdded={onAddProject} pickDirectory={pickDirectory} />
      </div>
      {projects.length === 0 ? (
        <div className="dsw-mb-picker-empty"><Icon name="folder" size={26} /><strong>还没有项目</strong><p>点右上角「添加项目」，选一个项目文件夹就行。</p></div>
      ) : (
        <div className="dsw-mb-picker-grid">
          {projects.map((item) => {
            const st = stateOf(item); const status = st?.status || 'idle'
            const summary = st?.summary
            return (
              <article className="dsw-mb-project-card" key={item.id}>
                <button type="button" className="dsw-mb-project-card-main" onClick={() => open(item)}>
                  <span className="dsw-mb-project-card-icon"><Icon name="repo" size={20} /></span>
                  <span className="dsw-mb-project-card-text">
                    <strong>{item.title}</strong>
                    <small title={item.info?.path || ''}>{item.info?.path || '本地项目'}</small>
                  </span>
                  <span className={`dsw-mb-project-card-status is-${status}`}>{STATUS_LABEL[status] || status}{status === 'ready' && summary ? ` · ${summary.files ?? summary.sourceFiles ?? 0} 个文件` : ''}</span>
                  <Icon name="arrowRight" size={16} />
                </button>
                <button type="button" className="dsw-mb-project-delete" onClick={() => { setPendingDelete(item); setDeleteChecked(false); setError(null) }} title="删除这个项目的明白资料（不删源代码）">删除明白资料…</button>
              </article>
            )
          })}
        </div>
      )}
      {pendingDelete && (
        <div className="dsw-ai-dialog-backdrop" role="presentation">
          <div className="dsw-ai-confirm" role="dialog" aria-modal="true" aria-labelledby="dsw-mb-delete-title">
            <span className="dsw-ai-empty-art"><Icon name="warning" size={24} /></span>
            <h2 id="dsw-mb-delete-title">删除「{pendingDelete.title}」的明白资料？</h2>
            <p>将从本机删除这个项目的：代码地图、AI 说明与知识卡片、我的说明书与笔记、语义索引缓存，以及写进项目里的「明白」提醒块。项目会从列表中移除。</p>
            <p><strong>不会删除你的项目源代码文件。</strong>删除后需要重新建图/生成才能恢复。</p>
            {error && <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />{error}</h3></div>}
            <label className="dsw-mb-delete-check"><input type="checkbox" checked={deleteChecked} onChange={(e) => setDeleteChecked(e.target.checked)} /><span>我明白：只清理明白的资料，源代码不动，但地图和说明需要重新生成</span></label>
            <div className="dsw-ai-dialog-actions">
              <button type="button" className="dsw-wiki-btn" disabled={deleting} onClick={() => setPendingDelete(null)}>先不删</button>
              <button type="button" className="dsw-wiki-btn is-primary" disabled={!deleteChecked || deleting} onClick={confirmDelete}>{deleting ? <Spinner size={14} /> : <Icon name="close" size={14} />}确认删除明白资料</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function TryLocateCard({ projectId, state, showToast }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [semantic, setSemantic] = useState(null)
  const [modelBusy, setModelBusy] = useState(false)
  const timerRef = useRef(null)
  useEffect(() => { apiFetch('/semantic/action', { method: 'POST', body: JSON.stringify({ action: 'status' }) }).then((r) => setSemantic(r.semantic || null)).catch(() => {}) }, [])
  useEffect(() => () => clearTimeout(timerRef.current), [])
  const ready = Boolean(state?.snapshot)
  async function run(problem) {
    const q = String(problem ?? text).trim(); if (!q) return
    setBusy(true); setError(null); setWaiting(false)
    try {
      const r = await apiFetch('/translator/action', { method: 'POST', body: JSON.stringify({ action: 'locate', projectId, text: q }) })
      setResult(r); setBusy(false)
    } catch (err) {
      const msg = String(err?.message || err)
      setBusy(false)
      if (/还在分析中|准备中/.test(msg)) { setWaiting(true); timerRef.current = setTimeout(() => { void run(q) }, 2600) }
      else setError(msg)
    }
  }
  async function changeModel(model) {
    setModelBusy(true)
    try {
      const r = await apiFetch('/semantic/action', { method: 'POST', body: JSON.stringify({ action: 'setModel', model }) })
      setSemantic(r.semantic || null)
      showToast?.(model === 'auto' ? '语义模型已恢复自动' : '已切换语义模型；首次用该模型会先建索引，稍慢一点')
    } catch (err) { showToast?.(err.message) } finally { setModelBusy(false) }
  }
  const engine = result?.engine || null
  const rerank = engine?.rerank || null
  const candidates = (result?.candidates || []).slice(0, 5)
  const routed = (result?.candidates || []).filter((c) => c.navigation?.viaEvent && c.navigation?.toEffect).slice(0, 2)
  const statusLabel = result?.status === 'candidates' ? '找到了一些有依据的线索' : result?.status === 'uncertain' ? '找到一些可能相关的位置，还不能确定' : '暂时没有定位到可靠位置'
  return (
    <section className="dsw-mb-card dsw-mb-locate-card">
      <div className="dsw-mb-locate-head">
        <div>
          <span className="dsw-wiki-page-kicker"><Icon name="target" size={14} />试试定位</span>
          <h3>用大白话说一个问题，看明白找到哪</h3>
          <p>只读，不会改代码或地图。真正的修改入口在 DSH 编程助手对话里：把工作区切到项目目录后说问题，助手会调用 <code>workspace_wiki_locate</code>；也可以直接说「用明白的 locate 查一下：……」。</p>
        </div>
        {semantic?.candidates?.length > 0 && (
          <label className="dsw-mb-locate-model"><span>语义模型</span>
            <select value={semantic.overrideModel || 'auto'} disabled={modelBusy} onChange={(e) => void changeModel(e.target.value)}>
              <option value="auto">自动（推荐）</option>
              {semantic.candidates.map((c) => <option key={c.model} value={c.model}>{c.label}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="dsw-mb-locate-form">
        <textarea rows="2" value={text} onChange={(e) => setText(e.target.value)} placeholder="例如：点新消息通知弹窗后，没有跳到对应会话并定位到那条消息" />
        <button type="button" className="dsw-wiki-btn is-primary" disabled={busy || !text.trim()} onClick={() => void run()}>{busy ? <Spinner size={14} /> : <Icon name="target" size={14} />}{busy ? '正在找…' : waiting ? '等待项目资料准备中…' : '找位置'}</button>
      </div>
      {!ready && !busy && <p className="dsw-wiki-fineprint">项目资料还没准备好；先点上方「更新资料/开始建立地图」，或稍等几秒再试。</p>}
      {waiting && <p className="dsw-wiki-fineprint"><Spinner size={13} /> 项目资料正在准备中，稍等几秒自动重试…</p>}
      {error && <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />{error}</h3></div>}
      {result && (
        <div className="dsw-mb-locate-result">
          <div className="dsw-mb-locate-summary">
            <strong>{statusLabel}</strong>
            <span className={`dsw-mb-locate-chip ${rerank?.applied ? 'is-ok' : 'is-muted'}`}>语义模型：{engine?.semanticModel || '未启用'}</span>
            <span className={`dsw-mb-locate-chip ${rerank?.applied ? 'is-ok' : 'is-muted'}`}>地图重排：{rerank?.applied ? '已生效' : `未生效${rerank?.reason ? `（${rerank.reason}）` : ''}`}</span>
            <button type="button" className="dsw-wiki-link-btn" onClick={async () => { const ok = await copyText(`用明白的 locate 查一下：${text.trim()}`); showToast?.(ok ? '已复制给助手的问法' : '复制失败') }}><Icon name="copy" size={13} />复制给助手的问法</button>
          </div>
          {candidates.length > 0 ? <ul className="dsw-mb-locate-list">{candidates.map((c) => (
            <li key={c.id || `${c.file}:${c.startLine}`}>
              <code>{c.file}:{c.startLine}–{c.endLine}</code>
              <span className={`dsw-mb-locate-conf is-${c.confidence}`}>{c.confidence === 'high' ? '较有依据' : c.confidence === 'medium' ? '中等' : '需核实'}</span>
              <span>{c.modelReason || c.reason}{c.symbolName ? `（${c.symbolName}）` : ''}</span>
            </li>
          ))}</ul> : <p className="dsw-wiki-muted">没有找到候选。可以换一种更具体的说法再试。</p>}
          {routed.length > 0 && <div className="dsw-mb-locate-routes"><strong>地图上可走通的路线</strong>{routed.map((c, i) => <div key={i}><small>入口可达：{c.navigation.eventPath || '—'}</small><small>去向：{c.navigation.effectPath || '—'}</small></div>)}</div>}
          {result.warnings?.length > 0 && <p className="dsw-wiki-fineprint">说明：{result.warnings.join('；')}</p>}
          <p className="dsw-wiki-fineprint">这些是静态地图候选，还需读真实源码核实；不会自动改代码。</p>
        </div>
      )}
    </section>
  )
}

function useLibrary(refresh) {
  const [result, setResult] = useState({ projects: [], meta: {} })
  useEffect(() => { apiFetch('/library').then((r) => setResult({ projects: r.projects || [], meta: { dataDir: r.dataDir || null, corruptFiles: r.corruptFiles || [] } })).catch(() => {}) }, [refresh])
  return [result.projects, result.meta]
}

export function PersonalProjectView({ projectId, mode, navigate, state, ensureRepo, refreshRepo, showToast, pickDirectory }) {
  const [refresh, setRefresh] = useState(0)
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) setRefresh((x) => x + 1) }, 5000); return () => clearInterval(timer) }, [])
  const [merged, meta] = useLibrary(refresh)
  const entry = merged.find((p) => p.id === projectId)
  const profile = entry?.profile || {}
  const [title, setTitle] = useState(entry?.title || '')
  const [intent, setIntent] = useState(profile.intent || '')
  const [goal, setGoal] = useState(profile.goal || '')
  const [nonGoals, setNonGoals] = useState(profile.nonGoals || '')
  const [preferences, setPreferences] = useState((profile.preferences || []).join('，'))
  const [termsText, setTermsText] = useState((profile.terms || []).map((t) => `${t.myTerm}=${t.actual}`).join('\n'))
  const [contextOn, setContextOn] = useState(profile.contextEnabled !== false)
  const [audience, setAudience] = useState(profile.audience === 'developer' ? 'developer' : 'owner')
  const [noteText, setNoteText] = useState(''); const [noteKind, setNoteKind] = useState('decision')
  const [noteToDelete, setNoteToDelete] = useState(null)
  const [restorePath, setRestorePath] = useState(null)
  const [dataBusy, setDataBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [profileConfirm, setProfileConfirm] = useState(false)
  useEffect(() => {
    if (!entry) return
    setTitle(entry.title || ''); const p = entry.profile || {}; setIntent(p.intent || ''); setGoal(p.goal || ''); setNonGoals(p.nonGoals || ''); setPreferences((p.preferences || []).join('，')); setTermsText((p.terms || []).map((t) => `${t.myTerm}=${t.actual}`).join('\n')); setContextOn(p.contextEnabled !== false); setAudience(p.audience === 'developer' ? 'developer' : 'owner')
  }, [entry?.id])
  useEffect(() => { if (!entry) ensureRepo(projectId) }, [entry?.id])
  if (!entry) return <div className="dsw-wiki-loading-inline"><Spinner size={18} />正在读取你的项目资料…</div>
  if (!state?.snapshot && mode !== 'notes') {
    return <div className="dsw-wiki-repo-page"><section className="dsw-mb-welcome"><span className="dsw-mb-spark"><Icon name="spark" size={30} /></span><h1>你好，我是「明白」</h1><p>我会先看懂 <strong>{entry.title}</strong>，再用你看得懂的话讲清楚它是什么、已经能做什么、你想改的效果可能在哪里。你不需要读代码。</p><p className="dsw-mb-sub">项目文件还在读取中{state?.status === 'analyzing' ? '，请稍等片刻…' : '。'}</p><div className="dsw-mb-actions"><button type="button" className="dsw-wiki-btn is-primary" onClick={() => { refreshRepo?.(projectId); navigate({ kind: 'repo', projectId, page: 'owner-docs' }) }}><Icon name="book" size={15} />准备我的项目说明</button><button type="button" className="dsw-wiki-btn" onClick={() => refreshRepo?.(projectId)}><Icon name="refresh" size={14} />刷新状态</button></div></section></div>
  }
  async function saveProfile() {
    try {
      const terms = termsText.split(/\n/).map((line) => { const at = line.indexOf('='); return at > 0 ? { myTerm: line.slice(0, at).trim(), actual: line.slice(at + 1).trim() } : null }).filter(Boolean)
      const res = await libAction({ action: 'updateProject', projectId, patch: { title, intent, goal, nonGoals, preferences: preferences.split(/[，,]/).map((x) => x.trim()).filter(Boolean), terms, contextEnabled: contextOn, audience } })
      setSaved(true); showToast(res?.truncated ? '已保存；超长内容已按上限保留' : '我的说明书已保存'); setTimeout(() => setSaved(false), 1600)
    } catch (err) { showToast(err.message) }
  }
  async function addNote() { try { const res = await libAction({ action: 'addNote', projectId, kind: noteKind, text: noteText }); setNoteText(''); setRefresh((x) => x + 1); showToast(res?.note?.truncated ? '已记下；超出上限的部分没有保存' : '已记入我的笔记') } catch (err) { showToast(err.message) } }
  async function delNote(note) { setNoteToDelete(note) }
  async function confirmDeleteNote() { if (!noteToDelete) return; try { await libAction({ action: 'deleteNote', projectId, id: noteToDelete.id }); setRefresh((x) => x + 1); showToast('笔记已删除') } catch (err) { showToast(err.message) } finally { setNoteToDelete(null) } }
  async function backupNow() { if (typeof pickDirectory !== 'function') { showToast('当前环境没有文件夹选择器'); return }; setDataBusy(true); try { const dir = await pickDirectory(); if (!dir) return; const res = await libAction({ action: 'backupData', destination: dir }); showToast(`备份完成：${res.backup.backupFile}`) } catch (err) { showToast(err.message) } finally { setDataBusy(false) } }
  async function restoreFlow() { if (typeof pickDirectory !== 'function') { showToast('当前环境没有文件夹选择器'); return }; try { const dir = await pickDirectory(); if (dir) setRestorePath(dir) } catch (err) { showToast(err.message) } }
  async function confirmRestore() { if (!restorePath) return; setDataBusy(true); try { const res = await libAction({ action: 'restoreData', source: restorePath }); setRestorePath(null); setRefresh((x) => x + 1); showToast(`已恢复 ${res.restore.files.length} 个文件，请重新打开项目说明查看`) } catch (err) { showToast(err.message) } finally { setDataBusy(false) } }
  const profileEditor = <details className="dsw-mb-card dsw-mb-readonly-edit"><summary><strong>我的说明书</strong> · 只读 · 要改先点这里（需二次确认）</summary><p className="dsw-wiki-fineprint">地图、地名、节点是只读的；说明、偏好、称呼这些只是你的资料，不是代码事实。这里的手动修改需要二次确认，也可以直接在编程助手里让助手代改。</p><div className="dsw-mb-card-head"><div><span className="dsw-wiki-page-kicker">只属于你</span><h2>我的说明书</h2><p>这里写的是你的想法和偏好，不是代码事实；AI 不会覆盖，生成说明时会参照。</p></div></div><div className="dsw-mb-form"><label><span>项目小名</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label><label><span>沟通受众模式</span><select value={audience} onChange={(e) => setAudience(e.target.value)}><option value="owner">小白模式（默认 · 先讲效果和验收）</option><option value="developer">开发者模式（直给文件:行号、调用链与技术取舍）</option></select></label><label className="is-wide"><span>它想帮你做成什么事</span><textarea rows="2" value={intent} onChange={(e) => setIntent(e.target.value)} /></label><label className="is-wide"><span>现在最想看到的效果</span><textarea rows="2" value={goal} onChange={(e) => setGoal(e.target.value)} /></label><label className="is-wide"><span>暂时不要做什么</span><textarea rows="2" value={nonGoals} onChange={(e) => setNonGoals(e.target.value)} placeholder="例如：先不要改界面，只把导出做好" /></label><label><span>希望我怎么解释（逗号分隔）</span><input value={preferences} onChange={(e) => setPreferences(e.target.value)} placeholder="说大白话，多打比方，先告诉怎么用" /></label><label className="is-wide"><span>我的叫法 = 项目里的实际功能（每行一条）</span><textarea rows="3" value={termsText} onChange={(e) => setTermsText(e.target.value)} placeholder={'我的账单页 = 导出清单页面\n收藏 = 星标笔记'} /></label></div><label className="dsw-mb-switch"><input type="checkbox" checked={contextOn} onChange={(e) => setContextOn(e.target.checked)} /><span><strong>让编程助手自动使用明白（说明书 + 代码地图）</strong><small>不用在对话里提醒或提「明白」：编程助手会先查代码地图，并带上你的说明书和人工笔记；关掉后本项目不带入，也不会自动调用。</small></span></label><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn is-primary" onClick={() => setProfileConfirm(true)}><Icon name={saved ? 'check' : 'file'} size={14} />{saved ? '已保存' : '保存我的说明书'}</button></div></details>
  return (
    <div className="dsw-wiki-repo-page is-ai dsw-mb-page">
      {mode === 'mingbai' && <>
        <section className="dsw-mb-hero"><div><span className="dsw-wiki-page-kicker"><Icon name="spark" size={14} />明白 · 我的项目</span><h1>{title || entry.title}</h1><p>{intent || '你还没告诉我它是做什么的。没关系，可以先写下你希望它帮你做到什么，我会记住。'}</p><div className="dsw-mb-actions"><button type="button" className="dsw-wiki-btn is-primary" onClick={() => navigate({ kind: 'repo', projectId, page: 'owner-docs' })}><Icon name="book" size={15} />看我的项目说明</button><button type="button" className="dsw-wiki-btn" onClick={() => navigate({ kind: 'repo', projectId, page: 'notes' })}><Icon name="file" size={14} />我的笔记</button></div></div><div className="dsw-mb-goal"><small>现在最想做好</small><strong>{goal || '还没有写，点开「我的笔记」里可以补充'}</strong></div></section>
        <MapMaintenance projectId={projectId} showToast={showToast} />
        <TryLocateCard projectId={projectId} state={state} showToast={showToast} />
      </>}
      {mode === 'notes' && <><div className="dsw-mb-hero"><div><span className="dsw-wiki-page-kicker">只保存在本机</span><h1>我的笔记</h1><p>你的决定、偏好、踩过的坑，或者下次想做的功能。用自己的话记，AI 会参考但不会覆盖或偷偷改写。</p></div></div>{meta?.corruptFiles?.length > 0 && <div className="dsw-wiki-notice is-warning"><h3><Icon name="warning" size={15} />有本地数据文件损坏，原文件已改名保留，请尽快备份或恢复。</h3><p>{meta.corruptFiles.map((f) => <span key={f}>{f}</span>)}</p></div>}<div className="dsw-mb-notes-layout"><div>{profileEditor}<section className="dsw-mb-card dsw-mb-backup-card"><h3>备份与恢复</h3><p>你的目标、称呼表、笔记和 AI 说明都存在本机。建议定期备份到你自己选的文件夹。</p>{meta?.dataDir && <p className="dsw-mb-data-path" title={meta.dataDir}>数据位置：{meta.dataDir}</p>}<div className="dsw-mb-actions"><button type="button" className="dsw-wiki-btn" disabled={dataBusy} onClick={backupNow}><Icon name="download" size={14} />备份到…</button><button type="button" className="dsw-wiki-btn" disabled={dataBusy} onClick={restoreFlow}><Icon name="upload" size={14} />从备份恢复…</button></div></section></div><div><section className="dsw-mb-card"><h2>记下一条</h2><div className="dsw-mb-note-kinds">{['decision', 'pitfall', 'idea'].map((k) => <button type="button" key={k} className={noteKind === k ? 'is-active' : ''} onClick={() => setNoteKind(k)}>{k === 'decision' ? '决定 / 偏好' : k === 'pitfall' ? '踩坑与解决' : '想法 / 待办'}</button>)}</div><textarea className="dsw-mb-big-input" rows="4" value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="例如：导出文件名必须带日期，方便我按时间找；日期放在标题前面，用横杠连接。" /><div className="dsw-mb-actions"><button type="button" className="dsw-wiki-btn is-primary" disabled={!noteText.trim()} onClick={addNote}><Icon name="check" size={14} />记下来</button></div></section><div className="dsw-mb-note-list">{(entry.notes || []).length === 0 ? <p className="dsw-wiki-muted">还没有笔记。记下一条，下次交给编程助手时就能用上。</p> : (entry.notes || []).slice().reverse().map((note) => <article key={note.id} className={`dsw-mb-note is-${note.kind}`}><div><span>{note.kind === 'decision' ? '决定 / 偏好' : note.kind === 'pitfall' ? '踩坑' : '想法'}</span><small>{formatDate(note.createdAt)}</small><button type="button" onClick={() => delNote(note)} aria-label="删除笔记"><Icon name="close" size={13} /></button></div><p>{note.text}</p></article>)}</div></div></div>{noteToDelete && <div className="dsw-ai-dialog-backdrop" role="presentation"><div className="dsw-ai-confirm" role="dialog" aria-modal="true"><span className="dsw-ai-empty-art"><Icon name="warning" size={24} /></span><h2>删除这条笔记？</h2><p>“{noteToDelete.title}” 删除后不能撤销。建议先做一次数据备份。</p><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setNoteToDelete(null)}>先不删</button><button type="button" className="dsw-wiki-btn is-primary" onClick={confirmDeleteNote}>确认删除</button></div></div></div>}{restorePath && <div className="dsw-ai-dialog-backdrop" role="presentation"><div className="dsw-ai-confirm" role="dialog" aria-modal="true"><span className="dsw-ai-empty-art"><Icon name="upload" size={24} /></span><h2>用这个备份恢复全部数据？</h2><p>将用所选文件夹里最新的「明白-backup-*.json」覆盖本机目标、称呼表、笔记和 AI 说明；当前数据会先保留一份 .bak。</p><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setRestorePath(null)}>取消</button><button type="button" className="dsw-wiki-btn is-primary" disabled={dataBusy} onClick={confirmRestore}>{dataBusy ? '正在恢复…' : '确认恢复'}</button></div></div></div>}</>}
      {profileConfirm && <div className="dsw-ai-dialog-backdrop" role="presentation"><div className="dsw-ai-confirm" role="dialog" aria-modal="true"><h2>确认保存我的说明书？</h2><p>这些是你自己的目标和偏好，不是代码事实。保存会更新你的说明书，AI 生成说明时会参照它。地图、地名、节点保持只读，不会被这里改动。</p><div className="dsw-ai-dialog-actions"><button type="button" className="dsw-wiki-btn" onClick={() => setProfileConfirm(false)}>先不改</button><button type="button" className="dsw-wiki-btn is-primary" onClick={() => { setProfileConfirm(false); void saveProfile() }}>确认保存</button></div></div></div>}
    </div>
  )
}
