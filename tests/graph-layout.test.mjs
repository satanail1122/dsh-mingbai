import test from 'node:test'
import assert from 'node:assert/strict'

import { layoutGraph } from '../src/client/graph-layout.js'

test('layoutGraph lays a DAG into increasing columns and preserves node payload', () => {
  const nodes = [
    { id: 'a', label: '入口' },
    { id: 'b', label: '服务' },
    { id: 'c', label: '数据' },
  ]
  const edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
  const result = layoutGraph(nodes, edges, { nodeWidth: 180, nodeHeight: 56 })
  assert.equal(result.nodes.length, 3)
  const byId = Object.fromEntries(result.nodes.map((n) => [n.id, n]))
  assert.ok(byId.a.x < byId.b.x && byId.b.x < byId.c.x)
  assert.equal(byId.a.label, '入口')
  assert.equal(result.edges.every((e) => e.from && e.to), true)
  assert.equal(nodes[0].x, undefined, 'does not mutate input')
  assert.ok(result.width > 0 && result.height > 0)
})

test('layoutGraph keeps cycles finite and marks a return edge', () => {
  const result = layoutGraph(
    [{ id: 'a' }, { id: 'b' }],
    [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'a', to: 'a' }],
  )
  assert.equal(result.nodes.length, 2)
  assert.ok(result.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)))
  assert.ok(result.edges.some((e) => e.back === true))
})

test('layoutGraph places a dependency target to the right even when the target appears first in the input', () => {
  const result = layoutGraph(
    [{ id: 'target', label: 'booknotes' }, { id: 'caller', label: 'tests' }, { id: 'isolated' }],
    [{ from: 'caller', to: 'target' }],
  )
  const target = result.nodes.find((node) => node.id === 'target')
  const caller = result.nodes.find((node) => node.id === 'caller')
  assert.ok(caller.x < target.x, `${caller.x} should be left of ${target.x}`)
  assert.equal(result.edges[0].back, false)
})

test('layoutGraph packs disconnected nodes without overlap and ignores dangling edges', () => {
  const nodes = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}` }))
  const result = layoutGraph(nodes, [{ from: 'n0', to: 'missing' }], { nodeWidth: 150, nodeHeight: 50, maxWidth: 620 })
  assert.equal(result.edges.length, 0, 'dangling endpoints are discarded')
  for (let i = 0; i < result.nodes.length; i += 1) {
    for (let j = i + 1; j < result.nodes.length; j += 1) {
      const a = result.nodes[i]
      const b = result.nodes[j]
      const overlapX = a.x < b.x + 150 && b.x < a.x + 150
      const overlapY = a.y < b.y + 50 && b.y < a.y + 50
      assert.equal(overlapX && overlapY, false, `nodes ${a.id} and ${b.id} overlap`)
    }
  }
})

test('layoutGraph is deterministic and handles empty graphs', () => {
  const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const edges = [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }]
  assert.deepEqual(layoutGraph(nodes, edges), layoutGraph(nodes, edges))
  assert.deepEqual(layoutGraph([], []), { nodes: [], edges: [], width: 0, height: 0 })
})
