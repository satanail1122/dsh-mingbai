/**
 * 契约缺口 v2：配置键读写 + HTTP 路由声明/调用 的确定性抽取。
 * 输出一律是 hint（要按 file:line 读源码核实），不把猜测当结论。
 */

function lineIndex(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1)
  return (index) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= index) lo = mid; else hi = mid - 1 } return lo + 1 }
}

const CONFIG_READ = [
  /process\.env\.([A-Z_][A-Z0-9_]*)/g,
  /process\.env\[\s*['"]([^'"]+)['"]\s*\]/g,
  /import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g,
  /(?:os\.getenv|os\.environ\.get|os\.environ\.setdefault)\s*\(\s*['"]([^'"]+)['"]/g,
  /os\.environ\[\s*['"]([^'"]+)['"]\s*\]/g,
  /os\.(?:Getenv|LookupEnv)\s*\(\s*"([^"]+)"/g,
  /(?:getenv|qEnvironmentVariable)\s*\(\s*"([^"]+)"/g,
  /Environment\.GetEnvironmentVariable\s*\(\s*"([^"]+)"/g,
  /System\.getenv\s*\(\s*"([^"]+)"/g,
  /env::var\s*\(\s*"([^"]+)"/g,
]
const CONFIG_WRITE = [
  /process\.env\.([A-Z_][A-Z0-9_]*)\s*=/g,
  /process\.env\[\s*['"]([^'"]+)['"]\s*\]\s*=/g,
  /os\.environ\[\s*['"]([^'"]+)['"]\s*\]\s*=/g,
  /os\.Setenv\s*\(\s*"([^"]+)"/g,
  /qputenv\s*\(\s*"([^"]+)"/g,
  /env::set_var\s*\(\s*"([^"]+)"/g,
]

/** Config/env key reads and writes (regex over source lines; returns [{name, line, kind}]). */
export function extractConfigFacts(language, source) {
  const text = String(source || ''); const lineOf = lineIndex(text); const out = []; const seen = new Set()
  for (const re of CONFIG_READ) {
    for (const m of text.matchAll(re)) {
      const name = m[1]; if (!name) continue
      const key = `r:${name}:${m.index}`
      if (seen.has(key)) continue; seen.add(key)
      out.push({ name, line: lineOf(m.index), kind: 'read' })
    }
  }
  for (const re of CONFIG_WRITE) {
    for (const m of text.matchAll(re)) {
      const name = m[1]; if (!name) continue
      const key = `w:${name}:${m.index}`
      if (seen.has(key)) continue; seen.add(key)
      out.push({ name, line: lineOf(m.index), kind: 'write' })
    }
  }
  return out
}

function joinRoutePrefix(prefix, sub) {
  const p = String(prefix || '').replace(/\/+$/, '')
  const s = String(sub || '')
  if (!p) return s || '/'
  if (!s || s === '/') return p || '/'
  return `${p}${s.startsWith('/') ? s : '/' + s}`
}

/** HTTP route declarations: Go Gin (+Group) / net/http, Express, FastAPI (+APIRouter prefix), Spring Boot, Rust Axum/Actix. → [{method, path, line}] */
export function extractHttpRoutes(language, source) {
  const lines = String(source || '').split('\n'); const out = []
  const groupPrefix = new Map()
  let classPrefix = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // Prefix tracking: Go Gin `g := r.Group("/api/v1")`, FastAPI `router = APIRouter(prefix="/v1")`, Spring `@RequestMapping("/api")`
    const ginGroup = line.match(/\b([A-Za-z_]\w*)\s*:?=\s*[A-Za-z_]\w*\.Group\s*\(\s*"([^"]+)"/)
    if (ginGroup) groupPrefix.set(ginGroup[1], ginGroup[2])
    const pyRouter = line.match(/\b([A-Za-z_]\w*)\s*=\s*APIRouter\s*\([^)]*prefix\s*=\s*["']([^"']+)["']/)
    if (pyRouter) groupPrefix.set(pyRouter[1], pyRouter[2])
    const springClass = line.match(/@RequestMapping\s*\(\s*(?:value\s*=\s*|path\s*=\s*)?"([^"]+)"/)
    if (springClass && i + 1 < lines.length && /\bclass\b/.test(lines[i + 1] + (lines[i + 2] || ''))) {
      classPrefix = springClass[1]
      continue
    }

    // Go Gin / Echo: `r.GET("/users", ...)` or `g.POST("/items", ...)`
    for (const m of line.matchAll(/\b([A-Za-z_]\w*)\.(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s*\(\s*"([^"]+)"/g)) {
      const prefix = groupPrefix.get(m[1]) || ''
      out.push({ method: m[2], path: joinRoutePrefix(prefix, m[3]), line: i + 1 })
    }
    // Go net/http: `HandleFunc("/path", ...)`
    for (const m of line.matchAll(/\b(?:HandleFunc|Handle)\s*\(\s*"([^"]+)"/g)) out.push({ method: 'ANY', path: m[1], line: i + 1 })
    // Express / Koa / Fastify / Hono: `app.get('/path', ...)` (skip Python `@router.get`)
    for (const m of line.matchAll(/(?<!@)\b(?:app|router|server)\.(get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/gi)) {
      out.push({ method: m[1].toUpperCase(), path: m[2], line: i + 1 })
    }
    // FastAPI / Flask: `@router.get("/items")`
    for (const m of line.matchAll(/@([A-Za-z_]\w*)\.(get|post|put|delete|patch)\(\s*["']([^"']+)["']/gi)) {
      const prefix = groupPrefix.get(m[1]) || ''
      out.push({ method: m[2].toUpperCase(), path: joinRoutePrefix(prefix, m[3]), line: i + 1 })
    }
    // Java Spring Boot: `@GetMapping("/users")`, `@PostMapping(value = "/users")`
    for (const m of line.matchAll(/@(Get|Post|Put|Delete|Patch)Mapping\s*\(\s*(?:(?:value|path)\s*=\s*)?"([^"]+)"/g)) {
      out.push({ method: m[1].toUpperCase(), path: joinRoutePrefix(classPrefix, m[2]), line: i + 1 })
    }
    // Rust Axum / Actix: `.route("/users", get(list_users))` or `#[get("/users")]`
    for (const m of line.matchAll(/\.route\s*\(\s*"([^"]+)"\s*,\s*(get|post|put|delete|patch)\s*\(/gi)) {
      out.push({ method: m[2].toUpperCase(), path: m[1], line: i + 1 })
    }
    for (const m of line.matchAll(/#\[(get|post|put|delete|patch)\s*\(\s*"([^"]+)"/gi)) {
      out.push({ method: m[1].toUpperCase(), path: m[2], line: i + 1 })
    }
  }
  return out
}

function sliceCallArgs(text, openParenIndex) {
  let depth = 0
  let quote = ''
  for (let i = openParenIndex; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\') { i += 1; continue }
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '\'' || ch === '"' || ch === '`') { quote = ch; continue }
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return text.slice(openParenIndex, i + 1)
    }
  }
  return text.slice(openParenIndex, openParenIndex + 240)
}

/** HTTP client literal URL calls: JS fetch (inspecting method option) / axios, Python requests, C++ getJson, Go http.Get/Post. */
export function extractHttpCalls(language, source) {
  const lines = String(source || '').split('\n'); const out = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]; let m
    for (m of line.matchAll(/fetch\s*\(\s*['"`]([^'"`]+)['"`]/g)) {
      const windowText = lines.slice(i, Math.min(lines.length, i + 8)).join('\n')
      const openIdx = windowText.indexOf('(', m.index || 0)
      const callText = openIdx >= 0 ? sliceCallArgs(windowText, openIdx) : ''
      const litMethod = callText.match(/\bmethod\s*:\s*['"`](GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)['"`]/i)
      const dynMethod = !litMethod && /\bmethod\s*:\s*[A-Za-z_$]/.test(callText)
      const method = litMethod ? litMethod[1].toUpperCase() : dynMethod ? 'ANY' : 'GET'
      out.push({ method, path: m[1], line: i + 1 })
    }
    for (m of line.matchAll(/\baxios\.(get|post|put|delete|patch)\s*\(\s*['"`]([^'"`]+)['"`]/gi)) out.push({ method: m[1].toUpperCase(), path: m[2], line: i + 1 })
    for (m of line.matchAll(/\brequests\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/gi)) out.push({ method: m[1].toUpperCase(), path: m[2], line: i + 1 })
    for (m of line.matchAll(/\b(?:getJson|postJson|putJson|deleteJson|http\.(?:Get|Post))\s*\(\s*(?:QStringLiteral\s*\(\s*)?"([^"]+)"/g)) out.push({ method: /post/i.test(m[0]) ? 'POST' : /put/i.test(m[0]) ? 'PUT' : /delete/i.test(m[0]) ? 'DELETE' : 'GET', path: m[1], line: i + 1 })
  }
  return out
}

function normalizePath(value) {
  let path = String(value || '').trim().split('?')[0].split('#')[0].replace(/%[0-9a-f]{2}/gi, '%').replace(/\/+$/g, '')
  if (!path.startsWith('/')) path = '/' + path
  return path || '/'
}
const isWild = (seg) => /^(?::|<|\{|\*)|%\d|\$\{/.test(seg)

export function pathMatches(callPath, routePath) {
  const call = normalizePath(callPath).split('/').filter(Boolean)
  const route = normalizePath(routePath).split('/').filter(Boolean)
  // A route made only of wildcards (e.g. /:name) is too generic to claim a match.
  if (!route.some((segment) => !isWild(segment))) return false
  const attempt = (segs) => {
    if (segs.length !== route.length) return false
    for (let i = 0; i < route.length; i++) {
      if (isWild(route[i]) || isWild(segs[i])) continue
      if (route[i] !== segs[i]) return false
    }
    return true
  }
  if (attempt(call)) return true
  if (call[0] === 'api' && attempt(call.slice(1))) return true
  if (call[0] === 'api' && route[0] !== 'api') { /* prefix stripped above */ }
  return false
}

/**
 * Build http_route nodes, handler→route edges, hint edges from call sites,
 * and record the "no caller / unknown route" hints in the gaps table.
 * Evidence prefix: http-contract:
 */
export function bindHttpContracts(db) {
  db.exec("DELETE FROM edges WHERE evidence LIKE 'http-contract:%'")
  db.exec("DELETE FROM nodes WHERE kind='http_route'")
  db.exec("DELETE FROM gaps WHERE kind IN ('http_route_without_caller','http_call_unknown_route')")
  const insNode = db.prepare("INSERT OR REPLACE INTO nodes(id,kind,name,file_id,start_line,end_line,language,evidence,confidence) VALUES(?,?,?,'',1,1,'','http-cli','syntax')")
  const insEdge = db.prepare('INSERT INTO edges(from_id,to_id,kind,callee,qualifier,file_id,line,confidence,evidence) VALUES(?,?,?,?,?,?,?,?,?)')
  const gap = db.prepare('INSERT INTO gaps(file_id,kind,detail) VALUES(?,?,?)')
  const routes = db.prepare('SELECT method,path,file_id,line FROM http_routes ORDER BY method,path,file_id,line').all()
  const calls = db.prepare('SELECT method,path,file_id,line,owner_node FROM http_calls').all()
  const routeNodes = new Map()
  for (const route of routes) {
    const id = `http_route:${route.method} ${route.path}`
    routeNodes.set(`${route.method} ${route.path}`, id)
    insNode.run(id, 'http_route', `${route.method} ${route.path}`)
    const handler = db.prepare("SELECT id FROM nodes WHERE file_id=? AND kind IN ('function','method') AND start_line<=? AND end_line>=? ORDER BY (end_line-start_line) ASC LIMIT 1").get(route.file_id, route.line + 1, route.line + 1)
      || db.prepare("SELECT id FROM nodes WHERE file_id=? AND kind IN ('function','method') AND start_line>=? ORDER BY start_line ASC LIMIT 1").get(route.file_id, route.line)
    if (handler) insEdge.run(handler.id, id, 'handles_route', null, '', route.file_id, route.line, 'resolved', `http-contract: declares ${route.method} ${route.path}`)
  }
  let matched = 0; let unknownCalls = 0; const matchedRoutes = new Set()
  for (const call of calls) {
    const candidates = [...routeNodes.entries()].filter(([key]) => {
      const [method, ...rest] = key.split(' '); const path = rest.join(' ')
      return (call.method === 'ANY' || method === 'ANY' || method === call.method) && pathMatches(call.path, path)
    })
    if (!candidates.length) { unknownCalls += 1; gap.run(call.file_id, 'http_call_unknown_route', `${call.method} ${call.path} @ line ${call.line}: 没有匹配的路由声明`); continue }
    for (const [key, id] of candidates) {
      matchedRoutes.add(key); matched += 1
      if (call.owner_node && call.owner_node !== id) insEdge.run(call.owner_node, id, 'calls_route', null, '', call.file_id, call.line, 'heuristic', `http-contract: ${call.method} ${call.path} → ${key}`)
    }
  }
  let withoutCaller = 0
  for (const [key, id] of routeNodes.entries()) {
    if (matchedRoutes.has(key)) continue
    withoutCaller += 1
    const route = routes.find((item) => `${item.method} ${item.path}` === key)
    if (route) gap.run(route.file_id, 'http_route_without_caller', `${route.method} ${route.path} @ line ${route.line}: 地图里没找到对应的前端调用（可能动态 URL 或外部调用方）`)
  }
  return { routes: routes.length, calls: calls.length, matched, withoutCaller, unknownCalls }
}
