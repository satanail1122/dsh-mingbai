/**
 * Small deterministic layered layout for the interactive project map.
 * It deliberately has no DOM or React dependency so it can be tested on Node.
 */
export function layoutGraph(inputNodes, inputEdges, options = {}) {
  const nodeWidth = options.nodeWidth ?? 200
  const nodeHeight = options.nodeHeight ?? 58
  const gapX = options.gapX ?? 76
  const gapY = options.gapY ?? 24
  const padding = options.padding ?? 24
  const maxWidth = options.maxWidth ?? 1320
  const nodes = Array.isArray(inputNodes) ? inputNodes : []
  if (nodes.length === 0) return { nodes: [], edges: [], width: 0, height: 0 }
  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const edges = (Array.isArray(inputEdges) ? inputEdges : [])
    .filter((edge) => index.has(edge.from) && index.has(edge.to))
    .map((edge) => ({ ...edge }))
  const outgoing = nodes.map(() => [])
  const undirected = nodes.map(() => [])
  const indegree = nodes.map(() => 0)
  for (const edge of edges) {
    const from = index.get(edge.from)
    const to = index.get(edge.to)
    outgoing[from].push(to)
    undirected[from].push(to)
    undirected[to].push(from)
    if (from !== to) indegree[to] += 1
  }
  for (const list of outgoing) list.sort((a, b) => a - b)
  for (const list of undirected) list.sort((a, b) => a - b)

  const seen = new Array(nodes.length).fill(false)
  const components = []
  for (let i = 0; i < nodes.length; i += 1) {
    if (seen[i]) continue
    const stack = [i]
    const members = []
    seen[i] = true
    while (stack.length) {
      const cur = stack.pop()
      members.push(cur)
      for (const next of undirected[cur]) {
        if (!seen[next]) {
          seen[next] = true
          stack.push(next)
        }
      }
    }
    members.sort((a, b) => a - b)
    components.push(members)
  }
  components.sort((a, b) => b.length - a.length || a[0] - b[0])

  const positioned = new Array(nodes.length)
  const shelf = { x: padding, y: padding, rowHeight: 0 }
  for (const members of components) {
    const memberSet = new Set(members)
    const level = new Map()
    const roots = members.filter((i) => indegree[i] === 0 || outgoing[i].some((to) => !memberSet.has(to)))
    if (roots.length === 0) roots.push([...members].sort((a, b) => outgoing[b].length - outgoing[a].length || a - b)[0])
    const queue = []
    for (const root of roots.sort((a, b) => a - b)) {
      if (!level.has(root)) {
        level.set(root, 0)
        queue.push(root)
      }
    }
    const drainQueue = () => {
      while (queue.length) {
        const current = queue.shift()
        const nextLevel = level.get(current) + 1
        for (const next of outgoing[current]) {
          if (!memberSet.has(next) || next === current) continue
          if (!level.has(next)) {
            level.set(next, nextLevel)
            queue.push(next)
          }
        }
      }
    }
    // Let every zero-indegree root propagate first; only then seed members
    // that are reachable solely inside a cycle or from a non-root entry.
    drainQueue()
    for (const member of members) {
      if (level.has(member)) continue
      level.set(member, 0)
      queue.push(member)
      drainQueue()
    }
    const byLevel = new Map()
    for (const member of members) {
      const lv = level.get(member) ?? 0
      if (!byLevel.has(lv)) byLevel.set(lv, [])
      byLevel.get(lv).push(member)
    }
    let maxRow = 0
    const levels = [...byLevel.keys()].sort((a, b) => a - b)
    for (const lv of levels) maxRow = Math.max(maxRow, byLevel.get(lv).length)
    const compWidth = levels.length * nodeWidth + Math.max(0, levels.length - 1) * gapX
    const compHeight = maxRow * nodeHeight + Math.max(0, maxRow - 1) * gapY
    if (shelf.x + compWidth > padding + maxWidth && shelf.x > padding) {
      shelf.x = padding
      shelf.y += shelf.rowHeight + gapY * 1.5
      shelf.rowHeight = 0
    }
    const offsetX = shelf.x
    const offsetY = shelf.y
    for (const lv of levels) {
      const list = byLevel.get(lv).sort((a, b) => a - b)
      list.forEach((member, row) => {
        positioned[member] = {
          ...nodes[member],
          x: offsetX + lv * (nodeWidth + gapX),
          y: offsetY + row * (nodeHeight + gapY),
          level: lv,
          component: components.indexOf(members),
        }
      })
    }
    shelf.x += compWidth + gapX
    shelf.rowHeight = Math.max(shelf.rowHeight, compHeight)
  }

  const resultEdges = edges.map((edge) => {
    const from = positioned[index.get(edge.from)]
    const to = positioned[index.get(edge.to)]
    const back = from.level > to.level || (from.level === to.level && from.x >= to.x)
    return { ...edge, back }
  })
  const maxX = Math.max(...positioned.map((node) => node.x + nodeWidth))
  const maxY = Math.max(...positioned.map((node) => node.y + nodeHeight))
  return {
    nodes: positioned,
    edges: resultEdges,
    width: maxX + padding,
    height: maxY + padding,
  }
}
