/**
 * Deterministic navigation layer over a RepoWiki snapshot.
 * Project Compass IR covers most programming languages, but QML files are
 * indexed as assets. This module adds lightweight QML/JS nodes and edges
 * (functions, signals, property handlers, signal connections and Router calls)
 * without executing target code. Every edge keeps its file and line.
 */
const SKIP_CALL = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'console', 'typeof', 'new', 'delete', 'void', 'Math', 'Number', 'String', 'Boolean', 'Array', 'Object', 'JSON', 'Date', 'parseInt', 'parseFloat', 'isNaN', 'require', 'import', 'super', 'this', 'true', 'false', 'null', 'undefined'])
const GENERATED = /(^|\/)(client\.js|dist|build|vendor|node_modules|\.next|coverage)(\/|$)|\.min\.(js|css)$/i
const EVIDENCE = /(^|\/)(evidence|reports?|baselines?|snapshots?|__snapshots__|ui-baselines)(\/|$)/i

function stripCode(line) {
  // Remove literals before comments: a URL inside a string contains // and
  // must not truncate the line (which previously unbalanced QML function spans).
  return String(line || '')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, '""')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/, '')
}

function braceBalance(text) {
  const clean = stripCode(text)
  let delta = 0
  for (const ch of clean) { if (ch === '{') delta += 1; else if (ch === '}') delta -= 1 }
  return delta
}

function indentOf(line) { return String(line).match(/^\s*/)[0].replace(/\t/g, '    ').length }

function blockEnd(lines, start, indent) {
  let balance = 0; let opened = false
  for (let i = start; i < lines.length; i += 1) {
    const text = lines[i].text
    const delta = braceBalance(text)
    if (text.includes('{')) opened = true
    balance += delta
    if (i === start && opened && balance <= 0) return i + 1
    if (i > start && opened && balance <= 0) return i + 1
    if (!opened && i > start) {
      if (text.trim() && indentOf(text) <= indent) return i
    }
    if (opened && i > start + 1 && balance <= 0 && text.trim().endsWith('}')) return i + 1
  }
  return lines.length ? lines.at(-1).number : start + 1
}

function splitWords(value) {
  return [...new Set(String(value || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9_]+/).filter((w) => w.length > 1).map((w) => w.toLowerCase()))]
}

export async function buildNavigationIndex({ snapshot, getLines }) {
  const nodes = new Map(); const edges = []; const edgeKeys = new Set()
  const addNode = (node) => { if (!node.id || nodes.has(node.id)) return nodes.get(node.id); const value = { labels: [], aliases: [], ...node }; nodes.set(value.id, value); return value }
  const addEdge = (edge) => { const key = `${edge.from}|${edge.to}|${edge.kind}`; if (edge.from === edge.to || edgeKeys.has(key) || !nodes.has(edge.from) || !nodes.has(edge.to)) return; edgeKeys.add(key); edges.push(edge) }
  for (const file of snapshot.files || []) {
    if (GENERATED.test(file.id)) continue
    addNode({ id: `file:${file.id}`, kind: 'file', name: file.id.split('/').pop() || file.id, fileId: file.id, startLine: 1, endLine: Math.max(1, Number(file.loc) || 1), aliases: [file.id, file.id.replace(/\.[^.]+$/, '')], labels: [], sourceKind: file.kind || 'file' })
  }
  for (const symbol of snapshot.symbols || []) {
    if (GENERATED.test(symbol.fileId) || /\.(qml|js)$/i.test(symbol.fileId)) continue
    addNode({ id: `sym:${symbol.id}`, kind: 'symbol', symbolKind: symbol.kind, name: symbol.name, fileId: symbol.fileId, startLine: symbol.line, endLine: symbol.endLine || symbol.line, aliases: [symbol.signature || ''], labels: splitWords(symbol.name), sourceKind: 'ir' })
  }
  // IR call edges for non-QML symbols.
  const symId = new Map((snapshot.symbols || []).map((s) => [s.id, `sym:${s.id}`]))
  for (const edge of snapshot.graph?.symbol?.edges || []) {
    if (symId.has(edge.from) && symId.has(edge.to)) addEdge({ from: symId.get(edge.from), to: symId.get(edge.to), kind: 'calls', confidence: 'static', reason: '静态 IR 调用边' })
  }
  for (const file of snapshot.files || []) {
    if (GENERATED.test(file.id) || EVIDENCE.test(file.id) || !/\.(qml|js)$/i.test(file.id)) continue
    const lines = await getLines(file.id)
    if (!lines?.length) continue
    const fileNode = nodes.get(`file:${file.id}`)
    for (const row of lines) for (const m of row.text.matchAll(/\b(?:text|titleText|placeholderText|label)\s*:\s*["'`]([^"'`\n]{2,40})["'`]/g)) if (!fileNode.labels.includes(m[1])) fileNode.labels.push(m[1])
    const local = []
    for (let i = 0; i < lines.length; i += 1) {
      const row = lines[i]; const text = row.text
      let m = text.match(/^\s*function\s+([A-Za-z_]\w*)\s*\(/)
      if (m) {
        const end = blockEnd(lines, i, indentOf(text))
        local.push(addNode({ id: `qml:${file.id}#fn:${m[1]}@${row.number}`, kind: 'function', name: m[1], fileId: file.id, startLine: row.number, endLine: end, labels: [...splitWords(m[1]), m[1].toLowerCase()] }))
        continue
      }
      m = text.match(/^\s*signal\s+([A-Za-z_]\w*)\s*\(/)
      if (m) { local.push(addNode({ id: `qml:${file.id}#sig:${m[1]}@${row.number}`, kind: 'signal', name: m[1], fileId: file.id, startLine: row.number, endLine: row.number, labels: [m[1].toLowerCase()] })); continue }
      m = text.match(/^\s*(on[A-Z]\w*)\s*:/)
      if (m) { const end = blockEnd(lines, i, indentOf(text)); local.push(addNode({ id: `qml:${file.id}#handler:${m[1]}@${row.number}`, kind: 'handler', name: m[1], fileId: file.id, startLine: row.number, endLine: end, labels: [...splitWords(m[1]), 'click', 'event'] })); continue }
      m = text.match(/\b([A-Za-z_]\w*)\.connect\s*\(\s*function\b/)
      if (m) { const end = blockEnd(lines, i, indentOf(text)); local.push(addNode({ id: `qml:${file.id}#connect:${m[1]}@${row.number}`, kind: 'handler', name: `on:${m[1]}`, signalName: m[1], fileId: file.id, startLine: row.number, endLine: end, labels: [...splitWords(m[1]), 'connect', 'event'] })) }
    }
    fileNode.localNodes = local.map((n) => n.id)
  }
  const byName = new Map()
  for (const node of nodes.values()) if (['function', 'signal', 'handler'].includes(node.kind)) { const list = byName.get(node.name) || []; list.push(node); byName.set(node.name, list) }
  const routes = new Map()
  for (const node of [...nodes.values()]) {
    if (!['function', 'handler', 'signal', 'symbol'].includes(node.kind) || /\.qml$|\.js$/i.test(node.fileId || '') === false) continue
    const lines = await getLines(node.fileId)
    if (!lines?.length) continue
    const from = Math.max(0, node.startLine - 1); const to = Math.min(lines.length, node.endLine)
    for (let i = from; i < to; i += 1) {
      const row = lines[i]; const code = stripCode(row.text)
      const withoutComment = row.text.replace(/\/\/.*$/, '')
      for (const m of code.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) {
        const name = m[1]; if (SKIP_CALL.has(name) || name === node.name) continue
        let targets = byName.get(name) || []
        if (!targets.length) {
          // QML handler name for a signal: onActivated ↔ activated.
          const handler = name.startsWith('on') && name.length > 2 ? name[2].toLowerCase() + name.slice(3) : null
          if (handler) targets = nodes.get(node.fileId ? `qml:${node.fileId}#handler:${name}` : '') ? [] : (byName.get(handler) || [])
        }
        let picked = targets.filter((t) => t.fileId === node.fileId)
        if (!picked.length && targets.length === 1) picked = targets
        for (const target of picked.slice(0, 3)) addEdge({ from: node.id, to: target.id, kind: target.kind === 'signal' ? 'emits' : 'calls', confidence: 'name', reason: `源码中出现 ${name}(`, fileId: node.fileId, line: row.number })
      }
      for (const m of withoutComment.matchAll(/Router\.makeTarget\(\s*["']([^"']+)["']/g)) {
        const id = `route:${m[1]}`
        if (!nodes.has(id)) { const route = addNode({ id, kind: 'route', name: `route:${m[1]}`, labels: ['route', m[1]], startLine: 1, endLine: 1 }); routes.set(id, route) }
        addEdge({ from: node.id, to: id, kind: 'routes_to', confidence: 'static', reason: `构造路由目标 ${m[1]}`, fileId: node.fileId, line: row.number })
      }
      const emit = code.match(/^\s*(?:root\.)?([A-Za-z_]\w*)\.emit\s*\(|^\s*emit\s+([A-Za-z_]\w*)/)
      if (emit) { const name = emit[1] || emit[2]; for (const target of (byName.get(name) || []).filter((t) => t.kind === 'signal').slice(0, 2)) addEdge({ from: node.id, to: target.id, kind: 'emits', confidence: 'name', reason: `发出信号 ${name}`, fileId: node.fileId, line: row.number }) }
    }
  }
  // Connect signals to their .connect handlers (unique signal name, or same file).
  for (const handler of [...nodes.values()].filter((n) => n.kind === 'handler' && n.signalName)) {
    const signals = (byName.get(handler.signalName) || []).filter((n) => n.kind === 'signal')
    if (signals.length <= 4) for (const sig of signals) addEdge({ from: sig.id, to: handler.id, kind: 'connects', confidence: 'name', reason: `连接到信号 ${handler.signalName}`, fileId: handler.fileId, line: handler.startLine })
  }
  // File containment and import/dependency edges.
  for (const node of nodes.values()) {
    if (!node.fileId || node.id === `file:${node.fileId}`) continue
    if (nodes.has(`file:${node.fileId}`)) addEdge({ from: `file:${node.fileId}`, to: node.id, kind: 'contains', confidence: 'static' })
  }
  for (const edge of snapshot.graph?.file?.edges || []) {
    const from = String(edge.from || '').split('#')[0]; const to = String(edge.to || '').split('#')[0]
    if (nodes.has(`file:${from}`) && nodes.has(`file:${to}`)) addEdge({ from: `file:${from}`, to: `file:${to}`, kind: 'imports', confidence: 'static', reason: '文件依赖' })
  }
  const incoming = new Map(); const outgoing = new Map()
  for (const edge of edges) {
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, []); outgoing.get(edge.from).push(edge)
    if (!incoming.has(edge.to)) incoming.set(edge.to, []); incoming.get(edge.to).push(edge)
  }
  function findNode(fileId, line) {
    const base = nodes.get(`file:${fileId}`)
    if (!base) return null
    const own = edges.filter((e) => e.kind === 'contains' && e.from === base.id).map((e) => nodes.get(e.to)).filter((n) => n && n.startLine <= line && n.endLine >= line && n.kind !== 'file')
    return own.sort((a, b) => (a.endLine - a.startLine) - (b.endLine - b.startLine))[0] || base
  }
  function findNodeForRange(fileId, start, end) {
    const base = nodes.get(`file:${fileId}`)
    if (!base) return null
    const own = edges.filter((e) => e.kind === 'contains' && e.from === base.id).map((e) => nodes.get(e.to)).filter((n) => n && n.kind !== 'file' && n.startLine <= end && n.endLine >= start)
    const overlap = (node) => Math.max(0, Math.min(node.endLine, end) - Math.max(node.startLine, start))
    return own.sort((a, b) => overlap(b) - overlap(a) || (a.endLine - a.startLine) - (b.endLine - b.startLine))[0] || base
  }
  function neighborNodes(nodeId, direction = 'both') {
    const result = []
    if (direction !== 'out') for (const edge of incoming.get(nodeId) || []) result.push({ node: nodes.get(edge.from), edge, direction: 'in' })
    if (direction !== 'in') for (const edge of outgoing.get(nodeId) || []) result.push({ node: nodes.get(edge.to), edge, direction: 'out' })
    return result.filter((item) => item.node)
  }
  function reachablePaths(startId, direction, predicate, maxDepth = 5) {
    const paths = []; const queue = [{ id: startId, path: [], seen: new Set([startId]) }]
    while (queue.length) {
      const cur = queue.shift(); if (cur.path.length >= maxDepth) continue
      const next = direction === 'out' ? (outgoing.get(cur.id) || []).map((edge) => ({ id: edge.to, edge })) : (incoming.get(cur.id) || []).map((edge) => ({ id: edge.from, edge }))
      for (const { id, edge } of next) {
        const node = nodes.get(id); if (!node || cur.seen.has(id) || ['contains', 'imports'].includes(edge.kind)) continue
        const path = [...cur.path, { node, edge }]
        if (predicate(node, path)) { paths.push(path); if (paths.length >= 6) return paths; continue }
        queue.push({ id, path, seen: new Set([...cur.seen, id]) })
      }
    }
    return paths
  }
  function searchNodes(query, { limit = 20, kind = null, fileId = null } = {}) {
    const terms = [...new Set(String(query || '').toLowerCase().split(/[\s,，。;；/]+/).filter((w) => w.length >= 2))]
    const scored = []
    for (const node of nodes.values()) {
      if (kind && node.kind !== kind) continue
      if (fileId && node.fileId !== fileId) continue
      const hay = [node.name, ...(node.aliases || []), ...(node.labels || []), node.fileId || ''].join(' ').toLowerCase()
      let score = 0
      for (const term of terms) {
        const ascii = /^[a-z0-9_.-]+$/i.test(term)
        if (hay.split(/\s+/).includes(term)) score += ascii ? 8 : 4
        else if (hay.includes(term)) score += ascii ? 3 : 2
      }
      if (score > 0 && node.kind !== 'file') scored.push({ score, node })
    }
    return scored.sort((a, b) => b.score - a.score || a.node.fileId.localeCompare(b.node.fileId)).slice(0, limit).map((s) => s.node)
  }
  return { nodes, edges, incoming, outgoing, routes, findNode, findNodeForRange, neighborNodes, reachablePaths, searchNodes }
}
