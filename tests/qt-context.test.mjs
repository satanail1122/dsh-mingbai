import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, openMapDatabase } from '../lib/deep-map.js'
import { extractQtContextBindings, extractQtMemberTypes, extractQmlContextCalls, bindQtContext } from '../lib/qt-context.js'

const APP_H = 'class AppContext : public QObject {\n    Q_OBJECT\n    ApiClient m_api;\n};\n'
const APP_CPP = 'void AppContext::registerQml(QQmlContext *ctx) {\n    auto expose = [ctx](const char *name, QObject *o) { ctx->setContextProperty(QLatin1String(name), o); };\n    expose("apiClient", &m_api);\n}\n'
const API_H = 'class ApiClient : public QObject {\n    Q_OBJECT\npublic:\n    Q_INVOKABLE void login(const QString &user);\n};\n'
const QML = 'Item {\n    function onStart() {\n        apiClient.login("u")\n    }\n}\n'

test('qt-context extractors read expose bindings, member types and QML context calls', () => {
  assert.deepEqual(extractQtContextBindings(APP_CPP), [{ name: 'apiClient', member: 'm_api', line: 3 }])
  assert.ok(extractQtMemberTypes(APP_H).some((item) => item.member === 'm_api' && item.type === 'ApiClient'))
  const calls = extractQmlContextCalls(QML.split('\n').map((text, i) => ({ number: i + 1, text })), new Set(['apiClient']))
  assert.deepEqual(calls.map((call) => [call.name, call.method, call.line]), [['apiClient', 'login', 3]])
})

test('QML context property method call becomes a resolved_by_adapter edge to the C++ Q_INVOKABLE', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-qt-context-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = { 'src/AppContext.h': APP_H, 'src/app_context.cpp': APP_CPP, 'src/ApiClient.h': API_H, 'View.qml': QML }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(result.stats.qtContext.links, 1, JSON.stringify(result.stats.qtContext))

  const db = openMapDatabase(dbPath)
  try {
    const edge = db.prepare("SELECT from_id,to_id,kind,confidence,evidence FROM edges WHERE evidence LIKE 'qt-context:%'").get()
    assert.ok(edge)
    assert.match(edge.from_id, /View\.qml#fn:onStart/)
    assert.match(edge.to_id, /qtinv:.*ApiClient\.login/)
    assert.equal(edge.kind, 'calls')
    assert.equal(edge.confidence, 'resolved_by_adapter')
  } finally { db.close() }
})

test('no context binding means no bridge edge (context properties are the gate)', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-qt-context-neg-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = { 'src/ApiClient.h': API_H, 'View.qml': QML }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(result.stats.qtContext.links, 0)
})
