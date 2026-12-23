/**
 * Deterministic Qt/C++ metadata bridge. It reads Q_OBJECT class bodies and
 * emits plain graph facts: qt_class / qt_signal / qt_property / qt_invokable
 * nodes, class→member `contains` edges and `emits` sites. QML handlers named
 * `onXxx` are connected to a unique C++ signal `xxx` by the QML convention.
 * No target code is executed; name-based links are labelled as adapter edges.
 */

function stripStringsAndComments(text) {
  return String(text)
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/\/\/.*$/gm, (match) => ' '.repeat(match.length))
}

function blockEnd(lines, start) {
  let balance = 0; let opened = false
  for (let i = start; i < lines.length; i++) {
    const clean = stripStringsAndComments(lines[i])
    for (const ch of clean) { if (ch === '{') { balance += 1; opened = true } else if (ch === '}') balance -= 1 }
    if (opened && balance <= 0) return i
  }
  return lines.length - 1
}

function lineAt(text, index) {
  let line = 0
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === '\n') line += 1
  return line
}

function parseSignals(section, sectionStartLine) {
  const out = []
  const clean = stripStringsAndComments(section)
  // Split top-level declarations by ';'. Signals are function declarations, so
  // the last identifier before '(' is the signal name.
  for (const part of clean.split(';')) {
    if (!part.trim()) continue
    const match = part.match(/([A-Za-z_]\w*)\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*(?:const\s*)?(?:override\s*)?$/)
    if (!match) continue
    const name = match[1]
    if (['if', 'for', 'while', 'switch', 'return', 'signals', 'Q_SIGNALS'].includes(name)) continue
    out.push({ name, line: sectionStartLine + lineAt(section, part.lastIndexOf(match[1])) })
  }
  return out
}

/**
 * Scan one C/C++ file for Qt class metadata.
 * Returns { nodes, edges, emits } where nodes are deep-map node rows.
 */
export function extractQtMetadata(fileId, source) {
  const text = String(source || ''); const lines = text.split('\n')
  const nodes = []; const edges = []; const emits = []
  const cleanLines = stripStringsAndComments(text).split('\n')
  for (let i = 0; i < lines.length; i++) {
    const header = cleanLines[i] || ''
    const open = header.indexOf('{')
    const head = open >= 0 ? header.slice(0, open) : header
    const match = head.match(/^\s*(?:class|struct)\s+(?:[A-Z_][A-Z0-9_]*\s+)*([A-Za-z_]\w*)\b/)
    if (!match || header.includes(';')) continue
    // The opening brace may sit on the next non-empty line: `class Foo : public QObject\n{`.
    let braceLine = i
    if (open < 0) {
      let j = i + 1
      while (j < lines.length && !(cleanLines[j] || '').trim()) j++
      if (!(cleanLines[j] || '').trim().startsWith('{')) continue
      braceLine = j
    }
    const end = blockEnd(lines, braceLine)
    const block = lines.slice(i, end + 1).join('\n')
    const cleanBlock = stripStringsAndComments(block)
    if (!/\bQ_OBJECT\b|\bQ_GADGET\b/.test(cleanBlock) && !/\b(?:signals|Q_SIGNALS)\s*:/.test(cleanBlock)) continue
    const className = match[1]; const classLine = i + 1
    nodes.push({ id: `qtclass:${fileId}#${className}@${classLine}`, kind: 'qt_class', name: className, fileId, startLine: classLine, endLine: end + 1, evidence: 'Q_OBJECT', confidence: 'syntax' })
    // Q_PROPERTY declarations (usually one line each; tolerate multiple on one line).
    for (const property of cleanBlock.matchAll(/Q_PROPERTY\s*\(([^)]*)\)/g)) {
      const name = String(property[1]).trim().split(/\s+/)[1] || ''
      if (!/^[A-Za-z_]\w*$/.test(name)) continue
      const line = classLine + lineAt(block, property.index || 0)
      nodes.push({ id: `qtprop:${fileId}#${className}.${name}`, kind: 'qt_property', name, fileId, startLine: line, endLine: line, evidence: 'Q_PROPERTY', confidence: 'syntax' })
      edges.push({ from: `qtclass:${fileId}#${className}@${classLine}`, to: `qtprop:${fileId}#${className}.${name}`, kind: 'contains', line, fileId, evidence: 'Q_PROPERTY' })
    }
    // Q_INVOKABLE method names.
    for (const invokable of cleanBlock.matchAll(/Q_INVOKABLE\b[^;{}]*?\b([A-Za-z_]\w*)\s*\(/g)) {
      const name = invokable[1]
      if (!/^[A-Za-z_]\w*$/.test(name)) continue
      const line = classLine + lineAt(block, invokable.index || 0)
      nodes.push({ id: `qtinv:${fileId}#${className}.${name}@${line}`, kind: 'qt_invokable', name, fileId, startLine: line, endLine: line, evidence: 'Q_INVOKABLE', confidence: 'syntax' })
      edges.push({ from: `qtclass:${fileId}#${className}@${classLine}`, to: `qtinv:${fileId}#${className}.${name}@${line}`, kind: 'contains', line, fileId, evidence: 'Q_INVOKABLE' })
    }
    // signals: section up to the next access specifier / section label.
    const signalSections = [...cleanBlock.matchAll(/(?:^|\n)[ \t]*(?:signals|Q_SIGNALS)\s*:/g)]
    for (const sectionStart of signalSections) {
      const rest = cleanBlock.slice((sectionStart.index || 0) + sectionStart[0].length)
      const stop = rest.search(/(?:^|\n)[ \t]*(?:public|protected|private|slots|Q_SLOTS|signals|Q_SIGNALS)\b[^:]*:/)
      const section = stop < 0 ? rest : rest.slice(0, stop)
      const startLine = classLine + lineAt(block, sectionStart.index || 0)
      for (const signal of parseSignals(section, startLine)) {
        const id = `qtsignal:${fileId}#${className}.${signal.name}@${signal.line}`
        nodes.push({ id, kind: 'qt_signal', name: signal.name, fileId, startLine: signal.line, endLine: signal.line, evidence: 'Qt signal', confidence: 'syntax' })
        edges.push({ from: `qtclass:${fileId}#${className}@${classLine}`, to: id, kind: 'contains', line: signal.line, fileId, evidence: 'Qt signal' })
      }
    }
  }
  const clean = stripStringsAndComments(text)
  for (const match of clean.matchAll(/(?:^|[^\w])(?:Q_EMIT|emit)\s+([A-Za-z_]\w*)\s*\(/g)) {
    emits.push({ name: match[1], line: lineAt(text, match.index || 0) + 1 })
  }
  return { nodes, edges, emits }
}

/**
 * Post-parse linking: QML `onXxx` handlers ↔ unique C++ signal `xxx`, and
 * `emit xxx(...)` sites → signal node. All synthetic edges carry `qt-bridge:`
 * evidence so a rebuild can safely replace them.
 */
export function bindQtBridge(db) {
  db.exec("DELETE FROM edges WHERE evidence LIKE 'qt-bridge:%'")
  db.exec("DELETE FROM gaps WHERE kind IN ('qt_ambiguous_signal','qt_unknown_signal','qt_ambiguous_handler')")
  const signals = db.prepare("SELECT id,name FROM nodes WHERE kind='qt_signal'").all()
  const byName = new Map()
  for (const signal of signals) { if (!byName.has(signal.name)) byName.set(signal.name, []); byName.get(signal.name).push(signal) }
  const insert = db.prepare('INSERT INTO edges(from_id,to_id,kind,callee,qualifier,file_id,line,confidence,evidence) VALUES(?,?,?,?,?,?,?,?,?)')
  const gap = db.prepare('INSERT INTO gaps(file_id,kind,detail) VALUES(?,?,?)')
  let connects = 0; let emits = 0; let ambiguous = 0; let missing = 0
  const handlers = db.prepare("SELECT id,name,file_id,start_line FROM nodes WHERE kind IN ('function','handler') AND name LIKE 'on%' AND (file_id LIKE '%.qml' OR file_id LIKE '%.js')").all()
  for (const handler of handlers) {
    if (!/^on[A-Z]/.test(handler.name)) continue
    const signalName = handler.name[2].toLowerCase() + handler.name.slice(3)
    const candidates = byName.get(signalName) || []
    if (candidates.length === 1) {
      insert.run(candidates[0].id, handler.id, 'connects', signalName, '', handler.file_id, handler.start_line || 1, 'resolved_by_adapter', `qt-bridge: QML ${handler.name} ← C++ signal ${signalName}`)
      connects += 1
    } else if (candidates.length > 1) {
      ambiguous += 1
      gap.run(handler.file_id, 'qt_ambiguous_handler', `${handler.name} ↔ ${candidates.length} 个同名 C++ signal：${signalName}`)
    }
  }
  const emitRows = db.prepare('SELECT file_id,name,line FROM qt_emits').all()
  const ownerFor = db.prepare("SELECT id FROM nodes WHERE file_id=? AND kind IN ('function','method') AND start_line<=? AND end_line>=? ORDER BY (end_line-start_line) ASC LIMIT 1")
  for (const row of emitRows) {
    const candidates = byName.get(row.name) || []
    if (!candidates.length) { missing += 1; gap.run(row.file_id, 'qt_unknown_signal', `emit ${row.name} @ line ${row.line}: 未找到 C++ signal 定义`); continue }
    if (candidates.length > 1) { ambiguous += 1; gap.run(row.file_id, 'qt_ambiguous_signal', `emit ${row.name} @ line ${row.line}: ${candidates.length} 个同名 signal 候选`); continue }
    const owner = ownerFor.get(row.file_id, row.line, row.line)
    if (!owner) continue
    insert.run(owner.id, candidates[0].id, 'emits', row.name, '', row.file_id, row.line, 'resolved', `qt-bridge: emit ${row.name}`)
    emits += 1
  }
  return { connects, emits, ambiguous, missing }
}
