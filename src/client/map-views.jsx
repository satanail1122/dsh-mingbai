import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Icon, Spinner } from './icons.jsx'
import { apiFetch, formatDate } from './utils.js'

const PHASE_LABELS = {
  queued: '排队中',
  parsing: '正在解析源码结构',
  adapting: '正在接入界面事件与路由',
  binding: '正在绑定调用关系',
  done: '已建立',
  error: '失败',
  cancelled: '已取消',
}

const GAP_LABELS = {
  ambiguous_call: '同名调用有多个候选',
  unresolved_symbol: '找不到定义的调用',
  parse_failed: '文件解析失败',
  qml_adapter_failed: 'QML 适配失败',
}

async function mapAction(body) {
  return apiFetch('/map/action', { method: 'POST', body: JSON.stringify(body) })
}

/**
 * Manual map maintenance console. Opening the page only reads status; a build
 * starts exclusively when the user presses the button. No polling once idle.
 */
export function MapMaintenance({ projectId, showToast }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)

  const loadStatus = useCallback(async () => {
    try {
      const result = await mapAction({ action: 'status', projectId })
      if (alive.current) { setData(result); setError(null) }
      return result
    } catch (err) {
      if (alive.current) setError(err.message)
      return null
    }
  }, [projectId])

  useEffect(() => {
    alive.current = true
    void loadStatus()
    return () => { alive.current = false }
  }, [loadStatus])

  const jobStatus = data?.job?.status
  const active = jobStatus === 'queued' || jobStatus === 'running'
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => { if (!document.hidden) void loadStatus() }, 800)
    return () => clearInterval(timer)
  }, [active, loadStatus])

  async function startBuild() {
    if (busy) return
    setBusy(true); setError(null)
    try {
      const result = await mapAction({ action: 'start', projectId })
      setData((previous) => ({ job: result.job, map: previous?.map || { exists: false } }))
    } catch (err) {
      setError(err.message)
      void loadStatus()
    } finally { setBusy(false) }
  }

  async function cancelBuild() {
    if (busy || !data?.job?.id) return
    setBusy(true)
    try {
      await mapAction({ action: 'cancel', jobId: data.job.id })
      await loadStatus()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const map = data?.map || null
  const job = data?.job || null
  const hasMap = Boolean(map?.exists && !map?.error)
  const failed = jobStatus === 'failed'
  const staleCount = Number(map?.stale?.count) || 0
  const percent = job && job.total > 0 ? Math.max(0, Math.min(100, Math.round((job.done / job.total) * 100))) : null
  const phaseLabel = PHASE_LABELS[job?.phase] || PHASE_LABELS[job?.status] || '准备中'
  let stateLabel = '未建立'
  let stateClass = ''
  if (active) { stateLabel = '建立中'; stateClass = 'is-running' }
  else if (failed) { stateLabel = hasMap ? '上次更新失败' : '建立失败'; stateClass = 'is-error' }
  else if (hasMap) { stateLabel = staleCount > 0 ? '可能过期' : '已就绪'; stateClass = staleCount > 0 ? 'is-running' : 'is-ok' }
  else if (jobStatus === 'cancelled') { stateLabel = '已取消' }

  const headline = active ? '正在建立代码地图' : hasMap ? '代码地图已建立' : failed ? '地图还没有建立成功' : '先给这个项目建立一张代码地图'

  return (
    <section className="dsw-mb-card dsw-mb-map-console" aria-label="代码地图维护">
      <div className="dsw-mb-map-head">
        <div>
          <span className="dsw-wiki-page-kicker"><Icon name="map" size={14} />代码地图维护</span>
          <h2>{headline}</h2>
          <p>地图只在你点下面的按钮时建立或更新，打开页面不会自动运行。第一次可能多花一点时间；以后更新只重算内容有变化的文件。建立成功后默认只在项目根的 AGENTS.md（DSH 会自动加载）写入受管提醒块（已有 CLAUDE.md / agent.md / project.md 时一并同步）：编程助手自己会先查地图、再读真实源码——以后对话里不用再提「明白」或用工具名。</p>
        </div>
        <span className={`dsw-wiki-status ${stateClass}`}>
          {active ? <Spinner size={12} /> : <span className="dsw-wiki-status-dot" />}
          {stateLabel}
        </span>
      </div>

      {!data && !error && <p className="dsw-wiki-loading-inline"><Spinner size={16} />正在查看地图状态…</p>}
      {error && <div className="dsw-wiki-notice is-warning" role="alert"><h3><Icon name="warning" size={15} />{error}</h3></div>}

      {active && (
        <div className="dsw-mb-map-progress" role="status" aria-live="polite">
          <div className="dsw-mb-map-progress-head">
            <strong>{phaseLabel}</strong>
            <small>{job.total > 0 ? `${job.done} / ${job.total}` : '准备中…'}</small>
          </div>
          <div className={`dsw-wiki-progress ${percent === null ? 'is-indeterminate' : ''}`} aria-label="建立地图进度">
            <span style={percent === null ? undefined : { width: `${percent}%` }} />
          </div>
          <p>现在离开这个页面不会影响任务；回来后状态仍然显示。地图建立完成前，工具会告诉你还没有地图。</p>
          <div className="dsw-mb-actions">
            <button type="button" className="dsw-wiki-btn" onClick={cancelBuild} disabled={busy}>{busy ? <Spinner size={14} /> : <Icon name="close" size={14} />}取消建图</button>
          </div>
        </div>
      )}

      {failed && (
        <div className="dsw-wiki-notice is-warning" role="alert">
          <h3><Icon name="warning" size={15} />{hasMap ? '这次更新没有完成，旧地图还在，可以继续用（可能偏旧）' : '这次建立没有完成'}</h3>
          <p>{job?.error || '没有读到具体原因，可以再试一次。'}</p>
        </div>
      )}

      {hasMap && (
        <>
          <div className="dsw-mb-map-stats">
            <div><strong>{Number(map.nodes || 0).toLocaleString()}</strong><span>节点</span></div>
            <div><strong>{Number(map.edges || 0).toLocaleString()}</strong><span>关系</span></div>
            <div><strong>{Number(map.files?.ok || 0).toLocaleString()}</strong><span>已收录源码文件</span></div>
            <div><strong>{Number(map.gaps?.total || 0).toLocaleString()}</strong><span>没解析出的调用</span></div>
          </div>
          <p className="dsw-wiki-fineprint">
            建立于 {formatDate(map.builtAt) || '刚刚'}
            {map.files?.failed > 0 ? `；${map.files.failed} 个文件解析失败，已记入缺口` : ''}
            。依赖包、图片、日志、构建产物按规则不收录，所以文件数远小于仓库总文件数，这是正常的。
            「没解析出的调用」指代码里调了但地图找不到唯一目标的地方（比如同名函数、动态派发、标准库/第三方库调用），<strong>不是有 3 万个文件没扫</strong>；查询时这类位置会标成候选，具体以源码为准。
          </p>

          {staleCount > 0 && (
            <div className="dsw-wiki-notice is-warning" role="status">
              <h3><Icon name="warning" size={15} />地图可能过期：建立后又有 {staleCount} 个文件改过</h3>
              <p>地图还可以按改动前的内容查询，但会明确标出“可能过期”。需要更新时请手动点「更新地图」，不会在后台自动运行。</p>
              {map.stale?.files?.length > 0 && <small>例如：{map.stale.files.slice(0, 3).join('、')}{staleCount > 3 ? ` 等 ${staleCount} 个` : ''}</small>}
            </div>
          )}
          {staleCount === 0 && !active && <p className="dsw-wiki-fineprint">建立后没有发现已纳入地图的文件有改动。</p>}
          {!active && <p className="dsw-wiki-fineprint"><strong>自动使用：已开启</strong> —— 在 DSH 新会话里直接用大白话问就好，不必提「明白」或工具名；在别的工作区提到本项目时，助手也会按项目名/路径先查这张地图。</p>}

          {map.gaps?.total > 0 && (
            <details className="dsw-mb-map-gaps">
              <summary>查看没解析出的调用（{map.gaps.total} 处）——多数是系统/第三方库调用，属正常</summary>
              <ul>
                {(map.gaps.byKind || []).map((gap) => (
                  <li key={gap.kind}><span>{GAP_LABELS[gap.kind] || gap.kind}</span><strong>{gap.count}</strong></li>
                ))}
              </ul>
              <p className="dsw-wiki-fineprint">计数单位是「调用/引用处」，同一个文件可能出现多次。地图只分析项目自己的源码，调用标准库/第三方库（Qt、Go 标准库、Python 内置函数等）在项目里本来就没有定义，所以会记在这里，<strong>不影响地图正常使用</strong>；只有当你怀疑某个项目内部函数没连上时，才需要读源码确认。更新地图不会把这些第三方调用变成项目内定义，所以数字不会因此清零。</p>
            </details>
          )}
        </>
      )}

      {!active && (
        <div className="dsw-mb-actions">
          <button type="button" className="dsw-wiki-btn is-primary" onClick={startBuild} disabled={busy}>
            {busy ? <Spinner size={14} /> : <Icon name={hasMap ? 'refresh' : 'map'} size={15} />}
            {hasMap ? (staleCount > 0 ? '更新地图' : '手动更新地图') : '开始建立地图'}
          </button>
          {hasMap && <small className="dsw-wiki-muted">更新时只会重新解析有变化的文件；没变的部分直接复用。</small>}
        </div>
      )}
    </section>
  )
}
