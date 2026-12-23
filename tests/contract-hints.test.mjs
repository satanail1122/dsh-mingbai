import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap } from '../lib/deep-map.js'
import { deepContractHints } from '../lib/map-query.js'

const TS = [
  'export function readA(s: any) { return s.sharedRead }',
  'export function readB(s: any) { return s.sharedRead }',
  'export function readC(s: any) { return s.sharedRead }',
  'export function writeOnlyA(s: any) { s.orphan = 1 }',
  'export function writeOnlyB(s: any) { s.orphan = 2 }',
  '',
].join('\n')

const HEADER = 'class Speaker : public QObject {\n    Q_OBJECT\nsignals:\n    void neverHandled();\n};\n'
const CPP = 'void Speaker::speak() {\n    emit neverHandled();\n}\n'

test('contract hints report field read/write asymmetry and emitted Qt signals without a handler as hints', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-contract-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = { 'src/fields.ts': TS, 'src/Speaker.h': HEADER, 'src/speaker.cpp': CPP }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })

  const result = deepContractHints(dbPath, { detail: true })
  assert.equal(result.source, 'deep-map-sqlite')
  assert.ok(result.hints.some((hint) => hint.kind === 'field_read_without_writer' && hint.name === 'sharedRead'))
  assert.ok(result.hints.some((hint) => hint.kind === 'field_written_without_reader' && hint.name === 'orphan'))
  assert.ok(result.hints.some((hint) => hint.kind === 'qt_signal_without_handler' && hint.name === 'neverHandled'))
  assert.ok(result.hints.every((hint) => hint.confidence === 'hint' && hint.detail))
  assert.ok(result.counts.field_read_without_writer >= 1)
})

test('a QML onXxx handler removes the qt_signal_without_handler hint', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-contract-qml-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const qml = 'Item {\n    Connections {\n        function onNeverHandled() { }\n    }\n}\n'
  const files = { 'src/Speaker.h': HEADER, 'src/speaker.cpp': CPP, 'View.qml': qml }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  await buildSyntaxMap({ snapshot, getLines, dbPath })
  const result = deepContractHints(dbPath, { detail: true })
  assert.equal(result.hints.some((hint) => hint.kind === 'qt_signal_without_handler' && hint.name === 'neverHandled'), false)
})
