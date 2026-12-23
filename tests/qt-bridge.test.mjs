import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { buildSyntaxMap, openMapDatabase } from '../lib/deep-map.js'
import { extractQtMetadata } from '../lib/qt-bridge.js'
import { deepNeighbors } from '../lib/map-query.js'

const HEADER = [
  'class Speaker : public QObject {',
  '    Q_OBJECT',
  '    Q_PROPERTY(int volume READ volume WRITE setVolume NOTIFY volumeChanged)',
  'public:',
  '    Q_INVOKABLE void speak(const QString &text);',
  'signals:',
  '    void volumeChanged(int volume);',
  '    void finished();',
  'public slots:',
  '    void stop();',
  '};',
  '',
].join('\n')

const SOURCE = [
  '#include "Speaker.h"',
  '',
  'void Speaker::speak(const QString &text) {',
  '    emit finished();',
  '    emit volumeChanged(3);',
  '}',
  '',
].join('\n')

const QML = [
  'Item {',
  '    Connections {',
  '        function onFinished() { root.done() }',
  '    }',
  '    function done() {}',
  '}',
  '',
].join('\n')

test('Qt metadata: class, properties, invokables, signals and emit sites are extracted without execution', () => {
  const meta = extractQtMetadata('src/Speaker.h', HEADER)
  assert.equal(meta.nodes.filter((node) => node.kind === 'qt_class').length, 1)
  assert.equal(meta.nodes.filter((node) => node.kind === 'qt_signal').map((node) => node.name).join(','), 'volumeChanged,finished')
  assert.ok(meta.nodes.some((node) => node.kind === 'qt_property' && node.name === 'volume'))
  assert.ok(meta.nodes.some((node) => node.kind === 'qt_invokable' && node.name === 'speak'))
  assert.ok(meta.edges.some((edge) => edge.kind === 'contains' && edge.evidence === 'Qt signal'))

  const emits = extractQtMetadata('src/speaker.cpp', SOURCE).emits
  assert.deepEqual(emits.map((item) => item.name), ['finished', 'volumeChanged'])
})

test('class opening brace on the next line is still recognised', () => {
  const meta = extractQtMetadata('src/NextLine.h', 'class NextLine : public QObject\n{\n    Q_OBJECT\nsignals:\n    void done();\n};\n')
  assert.ok(meta.nodes.some((node) => node.kind === 'qt_class' && node.name === 'NextLine'))
  assert.ok(meta.nodes.some((node) => node.kind === 'qt_signal' && node.name === 'done'))
})

test('Qt bridge links QML onXxx handlers to a unique C++ signal and emit sites to the signal node', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-qt-bridge-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const files = { 'src/Speaker.h': HEADER, 'src/speaker.cpp': SOURCE, 'View.qml': QML }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(result.stats.qtBridge.connects, 1)
  assert.equal(result.stats.qtBridge.emits, 2)

  const db = openMapDatabase(dbPath)
  try {
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM nodes WHERE kind='qt_signal'").get().n, 2)
    assert.ok(db.prepare("SELECT id FROM nodes WHERE kind='qt_class' AND name='Speaker'").get())
    const links = db.prepare("SELECT from_id,to_id,confidence FROM edges WHERE evidence LIKE 'qt-bridge:%' AND kind='connects'").all()
    assert.equal(links.length, 1)
    assert.match(links[0].from_id, /qtsignal:.*Speaker\.finished/)
    assert.match(links[0].to_id, /View\.qml#fn:onFinished/)
    assert.equal(links[0].confidence, 'resolved_by_adapter')
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='emits' AND evidence LIKE 'qt-bridge:%'").get().n, 2)
  } finally { db.close() }

  const near = deepNeighbors(dbPath, { file: 'src/speaker.cpp', symbol: 'speak', direction: 'downstream' })
  assert.ok(near.neighbors.some((item) => item.kind === 'qt_signal' && item.name === 'finished' && item.edgeKind === 'emits'))
})

test('a signal name shared by two Qt classes stays ambiguous instead of picking one', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-qt-ambiguous-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const header2 = 'class Other : public QObject {\n    Q_OBJECT\nsignals:\n    void finished();\n};\n'
  const files = { 'src/Speaker.h': HEADER, 'src/speaker.cpp': SOURCE, 'src/Other.h': header2, 'View.qml': QML }
  const snapshot = { files: Object.keys(files).map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => files[id].trimEnd().split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(dir, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  assert.equal(result.stats.qtBridge.emits, 1, 'only the unique volumeChanged emit may resolve')
  assert.ok(result.stats.qtBridge.ambiguous >= 1)
  const db = openMapDatabase(dbPath)
  try {
    const emitRows = db.prepare("SELECT to_id FROM edges WHERE evidence LIKE 'qt-bridge:%' AND kind='emits'").all()
    assert.equal(emitRows.length, 1)
    assert.match(emitRows[0].to_id, /volumeChanged/)
    assert.equal(emitRows.some((row) => /finished/.test(row.to_id)), false, 'ambiguous finished must not become a resolved edge')
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM gaps WHERE kind='qt_ambiguous_signal'").get().n >= 1)
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM edges WHERE kind='connects' AND evidence LIKE 'qt-bridge:%'").get().n, 0)
  } finally { db.close() }
})
