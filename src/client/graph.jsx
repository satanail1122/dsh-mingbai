import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon } from './icons.jsx'
import { layoutGraph } from './graph-layout.js'
import { kindLabelKey } from './utils.js'

function truncate(text, max = 25) {
  const value = String(text ?? '')
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

export function GraphCanvas({ nodes: rawNodes, edges: rawEdges, selectedId, onSelect, query = '', t, nodeWidth = 204, nodeHeight = 62 }) {
  const layout = useMemo(
    () => layoutGraph(rawNodes, rawEdges, { nodeWidth, nodeHeight, gapX: 82, gapY: 24, maxWidth: 900 }),
    [rawNodes, rawEdges, nodeWidth, nodeHeight],
  )
  const markerId = `dsw-wiki-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const containerRef = useRef(null)
  const viewRef = useRef({ x: 0, y: 0, k: 1 })
  const dragRef = useRef(null)
  const suppressClickRef = useRef(false)
  const [viewport, setViewport] = useState({ width: 900, height: 520 })
  const [view, setViewState] = useState({ x: 0, y: 0, k: 1 })
  const setView = useCallback((next) => {
    viewRef.current = typeof next === 'function' ? next(viewRef.current) : next
    setViewState(viewRef.current)
  }, [])
  const fittedKey = useRef('')
  const nodeMap = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout])
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const matches = useMemo(() => {
    if (!normalizedQuery) return null
    return new Set(layout.nodes.filter((node) => String(node.label ?? '').toLocaleLowerCase().includes(normalizedQuery)).map((node) => node.id))
  }, [layout, normalizedQuery])

  const fit = useCallback(() => {
    if (!layout.width || !layout.height || !viewport.width || !viewport.height) return
    const pad = 30
    const k = Math.min(1.08, Math.max(0.18, Math.min((viewport.width - pad * 2) / layout.width, (viewport.height - pad * 2) / layout.height)))
    setView({ k, x: (viewport.width - layout.width * k) / 2, y: (viewport.height - layout.height * k) / 2 })
  }, [layout.width, layout.height, viewport.width, viewport.height, setView])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return undefined
    const measure = () => {
      const rect = element.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setViewport((old) => (Math.abs(old.width - rect.width) < 1 && Math.abs(old.height - rect.height) < 1 ? old : { width: rect.width, height: rect.height }))
      }
    }
    measure()
    let observer
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(element)
    }
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  useEffect(() => {
    const key = `${layout.width}:${layout.height}:${viewport.width}:${viewport.height}`
    if (fittedKey.current === key) return
    fittedKey.current = key
    fit()
  }, [layout.width, layout.height, viewport.width, viewport.height, fit])

  const zoomBy = useCallback((factor) => {
    setView((current) => {
      const nextK = Math.min(2.6, Math.max(0.18, current.k * factor))
      const cx = viewport.width / 2
      const cy = viewport.height / 2
      const worldX = (cx - current.x) / current.k
      const worldY = (cy - current.y) / current.k
      return { k: nextK, x: cx - worldX * nextK, y: cy - worldY * nextK }
    })
  }, [viewport.width, viewport.height, setView])

  const onPointerDown = (event) => {
    if (event.button !== 0) return
    // Nodes are controls, not drag handles. Capturing here would retarget the
    // pointerup/click away from the node and make selection silently fail.
    if (event.target?.closest?.('[data-graph-node]')) return
    dragRef.current = { startX: event.clientX, startY: event.clientY, originX: viewRef.current.x, originY: viewRef.current.y, moved: false, pointerId: event.pointerId }
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch {}
  }
  const onPointerMove = (event) => {
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) < 3) return
    drag.moved = true
    setView({ x: drag.originX + dx, y: drag.originY + dy, k: viewRef.current.k })
  }
  const finishDrag = () => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag?.moved) return
    suppressClickRef.current = true
    window.setTimeout(() => { suppressClickRef.current = false }, 80)
  }

  const nodeClass = (node) => {
    const classes = ['dsw-wiki-graph-node']
    if (selectedId === node.id) classes.push('is-selected')
    if (matches && !matches.has(node.id)) classes.push('is-dimmed')
    if (matches && matches.has(node.id)) classes.push('is-match')
    return classes.join(' ')
  }

  const pathFor = (from, to) => {
    if (from.id === to.id) {
      const x = from.x + nodeWidth - 16
      const y = from.y + 8
      return `M ${x} ${y} C ${x + 46} ${y - 38}, ${x + 46} ${y + nodeHeight + 16}, ${x + 18} ${y + nodeHeight - 2}`
    }
    const x1 = from.x + nodeWidth
    const y1 = from.y + nodeHeight / 2
    const x2 = to.x
    const y2 = to.y + nodeHeight / 2
    const bend = Math.max(42, Math.abs(x2 - x1) * 0.36)
    return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`
  }

  if (!layout.nodes.length) return <div className="dsw-wiki-graph-empty">{t('graphEmpty')}</div>

  return (
    <div className="dsw-wiki-graph-canvas" ref={containerRef}>
      <div className="dsw-wiki-graph-toolbar" role="toolbar" aria-label={t('architecture')}>
        <button type="button" className="dsw-wiki-icon-btn" onClick={() => zoomBy(1.2)} title={t('zoomIn')} aria-label={t('zoomIn')}><Icon name="zoomIn" /></button>
        <button type="button" className="dsw-wiki-icon-btn" onClick={() => zoomBy(1 / 1.2)} title={t('zoomOut')} aria-label={t('zoomOut')}><Icon name="zoomOut" /></button>
        <button type="button" className="dsw-wiki-icon-btn" onClick={fit} title={t('fitView')} aria-label={t('fitView')}><Icon name="fit" /></button>
      </div>
      {matches && matches.size === 0 && <div className="dsw-wiki-graph-nomatch" role="status">{t('mapNoMatch')}</div>}
      <svg
        className="dsw-wiki-graph-svg"
        width={viewport.width}
        height={viewport.height}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onWheel={(event) => {
          if (!event.ctrlKey && !event.metaKey) return
          event.preventDefault()
          zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12)
        }}
      >
        <defs>
          <marker id={markerId} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="dsw-wiki-graph-arrow" />
          </marker>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {layout.edges.map((edge, index) => {
            const from = nodeMap.get(edge.from)
            const to = nodeMap.get(edge.to)
            if (!from || !to) return null
            const dim = matches && !matches.has(from.id) && !matches.has(to.id)
            return (
              <path
                key={`${edge.from}-${edge.to}-${index}`}
                d={pathFor(from, to)}
                className={`dsw-wiki-edge ${edge.back ? 'is-back' : ''} ${dim ? 'is-dimmed' : ''}`}
                markerEnd={`url(#${markerId})`}
              />
            )
          })}
          {layout.nodes.map((node) => {
            const kindKey = kindLabelKey(node.kind)
            const kind = kindKey ? t(kindKey) : (node.kind || 'node')
            const risk = node.risk === 'high' ? t('riskHigh') : node.risk === 'medium' ? t('riskMedium') : ''
            const subtitle = `${kind}${risk ? ` · ${risk}` : ''}`
            return (
              <g
                key={node.id}
                data-graph-node={node.id}
                className={nodeClass(node)}
                data-kind={node.kind || 'other'}
                transform={`translate(${node.x} ${node.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${node.label} ${subtitle}`}
                aria-pressed={selectedId === node.id}
                onClick={() => { if (!suppressClickRef.current) onSelect(node.id) }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(node.id)
                  }
                }}
              >
                <rect className="dsw-wiki-node-box" width={nodeWidth} height={nodeHeight} rx="12" />
                <rect className="dsw-wiki-node-accent" width="4" height={nodeHeight - 20} x="0" y="10" rx="2" />
                <text className="dsw-wiki-node-label" x="16" y="26">{truncate(node.label, 25)}</text>
                <text className="dsw-wiki-node-meta" x="16" y="45">{truncate(subtitle, 30)}</text>
                {node.fileCount != null && <text className="dsw-wiki-node-count" x={nodeWidth - 14} y="26" textAnchor="end">{node.fileCount}</text>}
              </g>
            )
          })}
        </g>
      </svg>
    </div>
  )
}
