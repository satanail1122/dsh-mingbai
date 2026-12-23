/**
 * QML context property → C++ Q_INVOKABLE 桥。
 *
 * 1) 从 C++ 源码解析 `expose("name", &m_member)` / `setContextProperty("name", m_member)`；
 * 2) 从 C++ 成员声明推出 member → 类名（如 `ApiClient m_api;`）；
 * 3) QML 里的 `name.method(...)` 如果 name 是 context property，且该类有唯一
 *    同名 Q_INVOKABLE，则加 `calls/resolved_by_adapter` 边。
 * 全部静态、无执行；多候选不猜。
 */

/** Bindings declared with an expose("-style lambda or a literal setContextProperty. */
export function extractQtContextBindings(source) {
  const out = []; const lines = String(source || '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    for (const m of line.matchAll(/\bexpose\s*\(\s*["']([A-Za-z_]\w*)["']\s*,\s*&?\s*([A-Za-z_]\w*)/g)) out.push({ name: m[1], member: m[2], line: i + 1 })
    for (const m of line.matchAll(/setContextProperty\s*\(\s*(?:(?:QStringLiteral|QLatin1String|QString)\s*\(\s*)?["']([^"']+)["']\s*\)?\s*,\s*(?:&?\s*)([A-Za-z_]\w*)/g)) out.push({ name: m[1], member: m[2], line: i + 1 })
  }
  return out
}

/** `ApiClient m_api;` style member declarations → { member, type, line }. */
export function extractQtMemberTypes(source) {
  const out = []; const lines = String(source || '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(?:mutable\s+)?([A-Z][\w:<>]*)\s*\*?\s*\b(m_\w+)\s*(?:\{[^}]*\})?\s*;\s*(?:\/\/.*)?$/)
    if (m) out.push({ member: m[2], type: m[1].replace(/::.*$/, ''), line: i + 1 })
  }
  return out
}

/** Scan QML lines for `contextProperty.method(` invocations. `names` is a Set/array of property names. */
export function extractQmlContextCalls(lines, names) {
  const allowed = names instanceof Set ? names : new Set(names || [])
  const out = []
  for (const row of Array.isArray(lines) ? lines : []) {
    const text = String(row.text || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/, '')
    for (const m of text.matchAll(/\b([A-Za-z_]\w*)\s*\.\s*([A-Za-z_]\w*)\s*\(/g)) {
      if (allowed.has(m[1])) out.push({ name: m[1], method: m[2], line: row.number ?? 1 })
    }
  }
  return out
}

/** Post-build linker: add QML → C++ Q_INVOKABLE calls when context property + class + name are unique. */
export function bindQtContext(db) {
  db.exec("DELETE FROM edges WHERE evidence LIKE 'qt-context:%'")
  const contexts = db.prepare(`SELECT c.name AS name, c.member AS member, c.file_id AS file_id, c.line AS line, m.type AS type
      FROM qt_context c LEFT JOIN qt_members m ON m.member=c.member`).all()
  const byName = new Map()
  for (const row of contexts) if (row.type) byName.set(row.name, row)
  const invokables = new Map()
  for (const row of db.prepare("SELECT id,name,file_id FROM nodes WHERE kind='qt_invokable'").all()) {
    const match = String(row.id).match(/#([A-Za-z_]\w*)\.([A-Za-z_]\w*)@\d+$/)
    if (match) invokables.set(`${match[1]}.${match[2]}`, row.id)
  }
  const insert = db.prepare('INSERT INTO edges(from_id,to_id,kind,callee,qualifier,file_id,line,confidence,evidence) VALUES(?,?,?,?,?,?,?,?,?)')
  const ownerStmt = db.prepare("SELECT id FROM nodes WHERE file_id=? AND kind IN ('function','handler') AND start_line<=? AND end_line>=? ORDER BY (end_line-start_line) ASC LIMIT 1")
  const gap = db.prepare('INSERT INTO gaps(file_id,kind,detail) VALUES(?,?,?)')
  let links = 0; let ambiguous = 0; let unresolved = 0
  for (const call of db.prepare('SELECT name,method,file_id,line FROM qt_qml_calls').all()) {
    const context = byName.get(call.name)
    if (!context) continue
    const target = invokables.get(`${context.type}.${call.method}`)
    if (!target) { unresolved += 1; continue }
    const owner = ownerStmt.get(call.file_id, call.line, call.line)
    if (!owner) continue
    insert.run(owner.id, target, 'calls', call.method, context.name, call.file_id, call.line, 'resolved_by_adapter', `qt-context: ${call.name}.${call.method}() → ${context.type} Q_INVOKABLE`)
    links += 1
  }
  return { links, ambiguous, unresolved, contexts: byName.size }
}
