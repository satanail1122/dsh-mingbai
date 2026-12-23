import { createHash } from 'node:crypto'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'

const MAX_ARTICLE_BYTES = 2 * 1024 * 1024
const MAX_ASSET_BYTES = 20 * 1024 * 1024
const MAX_SEARCH_RESULTS = 50
const IMAGE_MIME = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
])
const IGNORED_DIRS = new Set(['node_modules', '.git', '.codewiki', '.project-compass', '.code-security'])
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

function digest(prefix, value, length = 24) {
  return createHash('sha256').update(`${prefix}\0${value}`).digest('hex').slice(0, length)
}

function isInside(root, target) {
  const rel = path.relative(root, target)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

function unquote(value) {
  const text = String(value ?? '').trim()
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1).replace(/\\(["'\\])/g, '$1')
  }
  return text
}

function cleanInlineTitle(value) {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim()
}

export function parseMarkdownMeta(input, fallbackName = 'Untitled') {
  let source = String(input ?? '').replace(/^\uFEFF/, '')
  let title = ''
  let body = source
  if (source.startsWith('---\n') || source.startsWith('---\r\n')) {
    const lines = source.split(/\r?\n/)
    let end = -1
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') {
        end = i
        break
      }
    }
    if (end > 0) {
      for (const line of lines.slice(1, end)) {
        const match = line.match(/^title\s*:\s*(.+?)\s*$/)
        if (match) title = unquote(match[1])
      }
      body = lines.slice(end + 1).join('\n').replace(/^\r?\n/, '')
    }
  }
  if (!title) {
    let fence = false
    for (const line of body.split(/\r?\n/)) {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence
        continue
      }
      if (fence) continue
      const heading = line.match(/^#\s+(.+?)\s*#*\s*$/)
      if (heading) {
        title = cleanInlineTitle(heading[1])
        break
      }
    }
  }
  if (!title) {
    const base = path.posix.basename(String(fallbackName).replaceAll('\\', '/'))
    title = base.replace(/\.(md|markdown)$/i, '') || 'Untitled'
  }
  return { title, body }
}

function plainText(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/[*_~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractDestinations(markdown) {
  const hrefs = new Set()
  const pattern = /!?\[[^\]]*\]\(\s*(<[^>\n]+>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g
  for (const match of markdown.matchAll(pattern)) {
    let href = match[1].trim()
    if (href.startsWith('<') && href.endsWith('>')) href = href.slice(1, -1)
    hrefs.add(href)
  }
  return [...hrefs]
}

async function walkFiles(root, { extensions = null, skipHidden = true } = {}) {
  const files = []
  async function walk(dir, relDir) {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => collator.compare(a.name, b.name))
    for (const entry of entries) {
      if (entry.name.startsWith('.') && skipHidden) continue
      if (entry.isSymbolicLink()) continue
      const abs = path.join(dir, entry.name)
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue
        await walk(abs, rel)
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase()
        if (!extensions || extensions.has(ext)) files.push({ abs, rel })
      }
    }
  }
  await walk(root, '')
  return files
}

function makeFolder(id, title, children = []) {
  return { type: 'folder', id, title, children }
}

function sortTree(nodes) {
  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
    return collator.compare(a.title, b.title)
  })
  for (const node of nodes) if (node.children) sortTree(node.children)
  return nodes
}

function insertTree(rootChildren, sourceId, relPath, articleNode, rootKey = '') {
  const parts = relPath.split('/').filter(Boolean)
  let level = rootChildren
  let prefix = ''
  for (let i = 0; i < parts.length - 1; i += 1) {
    prefix = prefix ? `${prefix}/${parts[i]}` : parts[i]
    const folderId = `folder:${sourceId}:${rootKey ? `${rootKey}/${prefix}` : prefix}`
    let folder = level.find((item) => item.type === 'folder' && item.id === folderId)
    if (!folder) {
      folder = makeFolder(folderId, parts[i], [])
      level.push(folder)
    }
    level = folder.children
  }
  level.push(articleNode)
}

function snippetFor(text, term) {
  const index = text.toLocaleLowerCase().indexOf(term)
  if (index < 0) return text.slice(0, 120) + (text.length > 120 ? '…' : '')
  const start = Math.max(0, index - 42)
  const end = Math.min(text.length, index + term.length + 86)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

export function createContentStore(config) {
  const baseDir = path.resolve(config.baseDir || process.cwd())
  const sourcesConfig = Array.isArray(config.sources) ? config.sources : []
  let snapshot = emptySnapshot()
  let refreshing = null

  function emptySnapshot() {
    return {
      generatedAt: new Date().toISOString(),
      revision: 0,
      sources: [],
      articles: new Map(),
      byRealPath: new Map(),
      assets: new Map(),
      assetsByPath: new Map(),
      searchRows: [],
      counts: { docs: 0, codewiki: 0 },
      warnings: [],
    }
  }

  function absConfigured(value) {
    return path.resolve(baseDir, String(value ?? ''))
  }

  async function addAsset(abs, allowedRoots, target, exactFile = false) {
    const ext = path.extname(abs).toLowerCase()
    const mime = IMAGE_MIME.get(ext)
    if (!mime) return
    let info
    try {
      info = await stat(abs)
    } catch {
      return
    }
    if (!info.isFile() || info.size > MAX_ASSET_BYTES) return
    let real
    try {
      real = await realpath(abs)
    } catch {
      return
    }
    if (!allowedRoots.some((root) => isInside(root, real) || (exactFile && root === real))) return
    const id = digest('asset', real)
    target.assets.set(id, { id, absPath: real, mime, size: info.size, allowedRoots: [...new Set(allowedRoots)] })
    target.assetsByPath.set(real, id)
  }

  async function scanSource(sourceConfig, next) {
    const id = String(sourceConfig.id ?? '')
    const kind = sourceConfig.kind === 'codewiki' ? 'codewiki' : 'markdown'
    const title = String(sourceConfig.title || (kind === 'codewiki' ? 'CodeWiki' : id || '文档'))
    const section = kind === 'codewiki' ? 'codewiki' : 'docs'
    const source = { id, kind, title, section, status: 'ready', count: 0, tree: [], warnings: [], error: null, projectId: sourceConfig.projectId || null }
    if (!id) {
      source.status = 'error'
      source.error = '来源缺少 id'
      return source
    }
    const allowedRoots = []
    const candidates = []
    const configuredPaths = kind === 'markdown'
      ? (Array.isArray(sourceConfig.paths) ? sourceConfig.paths : [])
      : [sourceConfig.repoPath].filter(Boolean)
    if (configuredPaths.length === 0) {
      source.status = 'error'
      source.error = kind === 'markdown' ? '未配置文档目录' : '未配置项目路径'
      return source
    }
    for (let rootIndex = 0; rootIndex < configuredPaths.length; rootIndex += 1) {
      const configured = configuredPaths[rootIndex]
      const root = absConfigured(configured)
      let info
      try {
        info = await stat(root)
      } catch {
        continue
      }
      let realRoot
      try {
        realRoot = await realpath(root)
      } catch {
        continue
      }
      allowedRoots.push(realRoot)
      if (kind === 'markdown') {
        const relativeToBase = path.relative(baseDir, root)
        const rootLabel = relativeToBase && !relativeToBase.startsWith('..') && !path.isAbsolute(relativeToBase)
          ? relativeToBase.split(path.sep).join('·')
          : path.basename(root)
        if (info.isFile()) {
          if (/\.(md|markdown)$/i.test(root)) candidates.push({ abs: root, rel: path.basename(root), real: realRoot, rootIndex, rootLabel })
        } else if (info.isDirectory()) {
          for (const item of await walkFiles(root, { extensions: new Set(['.md', '.markdown']) })) {
            candidates.push({ abs: item.abs, rel: item.rel, real: await realpath(item.abs).catch(() => item.abs), rootIndex, rootLabel })
          }
        }
      } else {
        const overview = path.join(root, 'CodeWiki.md')
        if (await stat(overview).then((s) => s.isFile()).catch(() => false)) {
          candidates.push({ abs: overview, rel: 'CodeWiki.md', real: await realpath(overview).catch(() => overview), overview: true })
        }
        const modules = path.join(root, '.codewiki', 'modules')
        if (await stat(modules).then((s) => s.isDirectory()).catch(() => false)) {
          for (const item of await walkFiles(modules, { extensions: new Set(['.md', '.markdown']) })) {
            candidates.push({
              abs: item.abs,
              rel: `.codewiki/modules/${item.rel}`,
              real: await realpath(item.abs).catch(() => item.abs),
            })
          }
        }
      }
    }
    if (allowedRoots.length === 0) {
      source.status = 'missing'
      source.error = kind === 'markdown' ? '配置的文档目录不存在' : '配置的项目路径不存在'
      return source
    }
    const assetConfigured = Array.isArray(sourceConfig.assetPaths) ? sourceConfig.assetPaths : []
    for (const configured of assetConfigured) {
      const root = absConfigured(configured)
      let realRoot
      try {
        realRoot = await realpath(root)
      } catch {
        continue
      }
      allowedRoots.push(realRoot)
      let info
      try {
        info = await stat(realRoot)
      } catch {
        continue
      }
      if (info.isFile()) {
        await addAsset(realRoot, allowedRoots, next, true)
      } else if (info.isDirectory()) {
        for (const item of await walkFiles(realRoot, { extensions: new Set(IMAGE_MIME.keys()) })) {
          await addAsset(item.abs, allowedRoots, next)
        }
      }
    }
    const directChildren = []
    const preserveRoot = kind === 'markdown' && configuredPaths.length > 1
    for (const item of candidates) {
      let real = item.real
      if (!allowedRoots.some((root) => isInside(root, real))) continue
      let info
      try {
        info = await stat(real)
      } catch {
        continue
      }
      if (!info.isFile()) continue
      if (info.size > MAX_ARTICLE_BYTES) {
        source.warnings.push(`${path.posix.basename(item.rel)} 超过 2 MiB，已跳过`)
        continue
      }
      let raw
      try {
        raw = await readFile(real, 'utf8')
      } catch {
        source.warnings.push(`${path.posix.basename(item.rel)} 无法读取，已跳过`)
        continue
      }
      if (raw.includes('\u0000')) continue
      const meta = parseMarkdownMeta(raw, item.rel)
      const articleId = digest('article', `${id}\0${real}`)
      const article = {
        id: articleId,
        sourceId: id,
        sourceTitle: title,
        section,
        kind,
        title: meta.title,
        relativePath: item.rel,
        absPath: real,
        markdown: meta.body,
        updatedAt: info.mtime.toISOString(),
        size: info.size,
        links: [],
      }
      next.articles.set(articleId, article)
      next.byRealPath.set(real, articleId)
      next.searchRows.push({
        id: articleId,
        title: meta.title,
        sourceTitle: title,
        section,
        relativePath: item.rel,
        text: plainText(meta.body),
      })
      const node = { type: 'article', id: articleId, title: meta.title, relativePath: item.rel, sourceId: id }
      if (item.overview) directChildren.push(node)
      else if (preserveRoot) {
        // Root id keeps subtrees separate even when configured paths share a basename.
        insertTree(directChildren, id, `${item.rootLabel}/${item.rel}`, node, `root${item.rootIndex}`)
      } else if (kind === 'codewiki') {
        // CodeWiki modules share one clear folder; overview stays at the top.
        const rel = item.rel.replace(/^\.codewiki\/modules\//, '')
        insertTree(directChildren, id, `模块文章/${rel}`, node)
      } else {
        insertTree(directChildren, id, item.rel, node)
      }
      source.count += 1
    }
    sortTree(directChildren)
    source.tree = directChildren
    if (source.count === 0) {
      source.status = source.warnings.length ? 'error' : 'empty'
      if (source.status === 'empty') source.error = kind === 'codewiki' ? '尚无 CodeWiki 文章' : '目录中没有 Markdown 文章'
    }
    next.counts[section] = (next.counts[section] ?? 0) + source.count
    // Resolve references after all sources and assets exist.
    for (const article of next.articles.values()) {
      if (article.sourceId !== id) continue
      article.allowedRoots = allowedRoots
    }
    return source
  }

  async function resolveHref(article, next, href) {
    const raw = String(href ?? '').trim()
    if (raw.startsWith('#')) {
      const anchor = safeDecode(raw.slice(1)) ?? raw.slice(1)
      return { href: raw, kind: 'anchor', anchor }
    }
    if (/^https?:\/\//i.test(raw)) return { href: raw, kind: 'external', url: raw }
    if (raw.startsWith('//')) return { href: raw, kind: 'external', url: `https:${raw}` }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return { href: raw, kind: 'blocked' }
    const hashIndex = raw.indexOf('#')
    const anchorRaw = hashIndex >= 0 ? raw.slice(hashIndex + 1) : ''
    const withoutAnchor = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw
    const decoded = safeDecode(withoutAnchor)
    if (decoded === null) return { href: raw, kind: 'blocked' }
    const queryless = decoded.split('?')[0]
    if (!queryless) return { href: raw, kind: 'anchor', anchor: safeDecode(anchorRaw) ?? anchorRaw }
    const candidate = path.isAbsolute(queryless) ? path.resolve(queryless) : path.resolve(path.dirname(article.absPath), queryless)
    let real
    try {
      real = await realpath(candidate)
      const info = await stat(real)
      if (!info.isFile()) throw new Error('not-file')
    } catch {
      return { href: raw, kind: 'unavailable', reason: 'missing', display: queryless }
    }
    if (!article.allowedRoots.some((root) => isInside(root, real) || root === real)) {
      return { href: raw, kind: 'unavailable', reason: 'outside', display: raw }
    }
    const articleId = next.byRealPath.get(real)
    if (articleId) {
      return { href: raw, kind: 'article', articleId, anchor: anchorRaw ? (safeDecode(anchorRaw) ?? anchorRaw) : '' }
    }
    if (IMAGE_MIME.has(path.extname(real).toLowerCase())) {
      const assetId = next.assetsByPath.get(real)
      if (assetId) {
        const asset = next.assets.get(assetId)
        return {
          href: raw,
          kind: 'asset',
          assetId,
          mime: asset.mime,
          url: `/api/dsh-workspace-wiki/asset?id=${encodeURIComponent(assetId)}`,
        }
      }
    }
    return { href: raw, kind: 'unavailable', reason: 'not-indexed', display: queryless }
  }

  async function refresh() {
    if (refreshing) return refreshing
    refreshing = (async () => {
      const next = emptySnapshot()
      next.revision = snapshot.revision + 1
      const usedIds = new Set()
      for (const sourceConfig of sourcesConfig) {
        if (usedIds.has(sourceConfig.id)) {
          next.sources.push({ id: sourceConfig.id, kind: sourceConfig.kind, title: sourceConfig.title, section: 'docs', status: 'error', count: 0, tree: [], warnings: [], error: '来源 id 重复' })
          continue
        }
        usedIds.add(sourceConfig.id)
        try {
          next.sources.push(await scanSource(sourceConfig, next))
        } catch (error) {
          next.sources.push({ id: String(sourceConfig.id ?? ''), kind: sourceConfig.kind, title: sourceConfig.title || '来源', section: sourceConfig.kind === 'codewiki' ? 'codewiki' : 'docs', status: 'error', count: 0, tree: [], warnings: [], error: '读取失败，请检查路径与权限' })
        }
      }
      for (const article of next.articles.values()) {
        const hrefs = extractDestinations(article.markdown)
        article.links = []
        for (const href of hrefs) article.links.push(await resolveHref(article, next, href))
        delete article.allowedRoots
      }
      next.generatedAt = new Date().toISOString()
      snapshot = next
      return indexPayload()
    })()
    try {
      return await refreshing
    } finally {
      refreshing = null
    }
  }

  function indexPayload() {
    return {
      generatedAt: snapshot.generatedAt,
      revision: snapshot.revision,
      counts: snapshot.counts,
      sources: snapshot.sources.map((source) => ({
        ...source,
        tree: source.tree,
      })),
      warnings: snapshot.warnings,
    }
  }

  function getArticle(id) {
    const article = snapshot.articles.get(String(id ?? ''))
    if (!article) return null
    const { absPath, allowedRoots, ...safe } = article
    return safe
  }

  async function getAsset(id) {
    const asset = snapshot.assets.get(String(id ?? ''))
    if (!asset) return null
    try {
      // Re-check the final path on every read: a file may have been replaced
      // by a symlink pointing outside the roots after indexing.
      const real = await realpath(asset.absPath)
      if (real !== asset.absPath) return null
      if (!asset.allowedRoots.some((root) => isInside(root, real) || root === real)) return null
      const info = await stat(real)
      if (!info.isFile() || info.size > MAX_ASSET_BYTES) return null
      const bytes = await readFile(real)
      if (bytes.length > MAX_ASSET_BYTES) return null
      return { id: asset.id, absPath: asset.absPath, mime: asset.mime, size: bytes.length, bytes }
    } catch {
      return null
    }
  }

  function search(query) {
    const raw = String(query ?? '').trim().toLocaleLowerCase()
    if (!raw) return []
    const terms = raw.split(/\s+/).filter(Boolean).slice(0, 8)
    const results = []
    for (const row of snapshot.searchRows) {
      const haystack = `${row.title} ${row.relativePath} ${row.text}`.toLocaleLowerCase()
      if (!terms.every((term) => haystack.includes(term))) continue
      results.push({
        type: 'article',
        id: row.id,
        title: row.title,
        section: row.section,
        sourceTitle: row.sourceTitle,
        relativePath: row.relativePath,
        snippet: snippetFor(row.text, terms[0]),
      })
      if (results.length >= MAX_SEARCH_RESULTS) break
    }
    return results
  }

  return {
    refresh,
    getArticle,
    getAsset,
    search,
    index: indexPayload,
    get snapshot() { return snapshot },
  }
}
