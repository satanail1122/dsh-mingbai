import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, extractSyntaxFacts, openMapDatabase } from '../lib/deep-map.js'

test('string-key field access is extracted in addition to member expressions', async () => {
  const facts = await extractSyntaxFacts('a.ts', 'typescript', 'export function f(o: any) { return o["seq"] }\nexport function g() { return value("seq") }\n')
  const seq = facts.fields.filter((field) => field.name === 'seq')
  assert.ok(seq.some((field) => field.evidence === 'subscript_string' && field.kind === 'read'))
  assert.ok(seq.some((field) => field.evidence === 'string_key_argument'))
})

test('QML property declarations and references produce field edges; dynamic access is a gap', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-field-strings-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = {
    'View.qml': 'Item {\n    property string draftText: ""\n    function show() {\n        return draftText\n    }\n}\n',
    'a.ts': 'export function f(o: any, key: string) { return o[key] }\n',
  }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })
  const db = openMapDatabase(dbPath)
  try {
    assert.ok(db.prepare("SELECT id FROM nodes WHERE id='field:draftText'").get())
    const qmlEdges = db.prepare("SELECT COUNT(*) AS n FROM edges WHERE to_id='field:draftText' AND evidence='qml_property_ref'").get().n
    assert.ok(qmlEdges >= 1, 'QML property reference should create a reads_field edge')
    assert.ok(db.prepare("SELECT 1 AS ok FROM gaps WHERE kind='dynamic_field_access' AND file_id='a.ts'").get())
  } finally { db.close() }
})
