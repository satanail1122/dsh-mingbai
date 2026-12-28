import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, openMapDatabase } from '../lib/deep-map.js'
import { extractHttpRoutes, extractHttpCalls } from '../lib/map-contracts.js'

test('JS/TS arrow functions, ES/CJS imports, and tsconfig path aliases resolve cross-file calls even with duplicate names', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-jsts-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
    'src/billing/calc.ts': 'export const formatTotal = (n: number) => `$${n.toFixed(2)}`\nexport const save = () => formatTotal(10)\n',
    'src/notes/store.ts': 'export const save = () => "note-saved"\n',
    'src/ui/BillingView.tsx': [
      'import { save as saveBill } from "@/billing/calc"',
      'import * as notes from "../notes/store"',
      'export const BillingView = () => {',
      '  saveBill()',
      '  return notes.save()',
      '}',
    ].join('\n'),
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: id.endsWith('.json') ? 'config' : 'source' })) }
  const getLines = async (id) => files[id].split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const built = await buildSyntaxMap({ snapshot, getLines, dbPath, embedModelDir: false })

  assert.equal(built.stats.jsTsBindings.resolved, 2, 'both aliased and namespace cross-file calls resolve cleanly')
  const db = openMapDatabase(dbPath)
  try {
    const names = db.prepare("SELECT name FROM nodes WHERE kind='function'").all().map((r) => r.name)
    assert.ok(names.includes('formatTotal'), 'arrow function extracted as function node')
    assert.ok(names.includes('BillingView'), 'React arrow component extracted as function node')
    const resolved = db.prepare("SELECT from_id, to_id, evidence FROM edges WHERE kind='calls' AND confidence='resolved'").all()
    assert.ok(resolved.some((e) => e.from_id.includes('BillingView') && e.to_id.includes('src/billing/calc.ts#def:save')))
    assert.ok(resolved.some((e) => e.from_id.includes('BillingView') && e.to_id.includes('src/notes/store.ts#def:save')))
  } finally { db.close() }
})

test('Python cross-file imports (absolute & relative) resolve duplicate-named functions', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mingbai-py-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'app/auth.py': 'def verify(token):\n    return bool(token)\n',
    'app/orders.py': 'def verify(order_id):\n    return order_id > 0\n',
    'app/api/handler.py': [
      'from app.auth import verify as verify_auth',
      'from .. import orders',
      'def handle_request(token, oid):',
      '    if verify_auth(token):',
      '        return orders.verify(oid)',
    ].join('\n'),
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const built = await buildSyntaxMap({ snapshot, getLines, dbPath, embedModelDir: false })

  assert.equal(built.stats.pyBindings.resolved, 2, 'both absolute and relative Python imports resolve')
  const db = openMapDatabase(dbPath)
  try {
    const resolved = db.prepare("SELECT from_id, to_id FROM edges WHERE kind='calls' AND confidence='resolved'").all()
    assert.ok(resolved.some((e) => e.from_id.includes('handle_request') && e.to_id.includes('app/auth.py#def:verify')))
    assert.ok(resolved.some((e) => e.from_id.includes('handle_request') && e.to_id.includes('app/orders.py#def:verify')))
  } finally { db.close() }
})

test('HTTP contracts extract fetch POST/DELETE methods, router group prefixes, Spring Boot, and Rust Axum/Actix routes', () => {
  const jsCalls = extractHttpCalls('javascript', [
    `fetch('/api/v1/orders', {`,
    `  method: 'POST',`,
    `  body: JSON.stringify(x)`,
    `})`,
    `fetch('/api/v1/orders/1', { method: 'DELETE' })`,
    `fetch('/api/v1/orders/2', { method: dynamicMethod })`,
    `fetch('/api/v1/health')`,
  ].join('\n'))
  assert.deepEqual(jsCalls.map((c) => `${c.method} ${c.path}`), [
    'POST /api/v1/orders',
    'DELETE /api/v1/orders/1',
    'ANY /api/v1/orders/2',
    'GET /api/v1/health',
  ])

  const ginRoutes = extractHttpRoutes('go', `g := r.Group("/api/v1")\ng.POST("/orders", createOrder)\n`)
  assert.deepEqual(ginRoutes.map((r) => `${r.method} ${r.path}`), ['POST /api/v1/orders'])

  const pyRoutes = extractHttpRoutes('python', `router = APIRouter(prefix="/api/v1")\n@router.delete("/orders/{id}")\ndef del_order(): pass\n`)
  assert.deepEqual(pyRoutes.map((r) => `${r.method} ${r.path}`), ['DELETE /api/v1/orders/{id}'])

  const springRoutes = extractHttpRoutes('java', `@RequestMapping("/api/users")\nclass UserController {\n  @GetMapping("/{id}")\n  User get() {}\n  @PostMapping(value = "/create")\n  void create() {}\n}\n`)
  assert.deepEqual(springRoutes.map((r) => `${r.method} ${r.path}`), ['GET /api/users/{id}', 'POST /api/users/create'])

  const rustRoutes = extractHttpRoutes('rust', `app.route("/api/ping", get(ping))\n#[post("/api/items")]\nasync fn add_item() {}\n`)
  assert.deepEqual(rustRoutes.map((r) => `${r.method} ${r.path}`), ['GET /api/ping', 'POST /api/items'])
})
