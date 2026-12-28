import MarkdownIt from 'markdown-it'

function decodeSafe(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function slugifyHeading(text) {
  const slug = String(text ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim()
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'section'
}

export function resolveArticleHref(article, href) {
  const raw = String(href ?? '')
  const links = Array.isArray(article?.links) ? article.links : []
  const exact = links.find((link) => link.href === raw)
  if (exact) return exact
  const decoded = decodeSafe(raw)
  const loose = links.find((link) => decodeSafe(link.href) === decoded)
  if (loose) return loose
  const trimmed = raw.trim()
  if (trimmed.startsWith('#')) return { href: raw, kind: 'anchor', anchor: decodeSafe(trimmed.slice(1)) }
  if (/^https?:\/\//i.test(trimmed)) return { href: raw, kind: 'external', url: trimmed }
  if (trimmed.startsWith('//')) return { href: raw, kind: 'external', url: `https:${trimmed}` }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return { href: raw, kind: 'blocked' }
  return { href: raw, kind: 'unavailable', display: trimmed }
}

const md = new MarkdownIt({
  html: false,
  linkify: false,
  breaks: false,
  typographer: false,
})

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const raw = token.attrGet('href') ?? ''
  const target = resolveArticleHref(env.article, raw)
  if (target.kind === 'external') {
    token.attrSet('href', target.url)
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  } else if (target.kind === 'article') {
    token.attrSet('href', '#wiki-article')
    token.attrSet('data-wiki-link', target.articleId)
    if (target.anchor) token.attrSet('data-anchor', target.anchor)
  } else if (target.kind === 'anchor') {
    token.attrSet('href', `#${target.anchor}`)
    token.attrSet('data-wiki-anchor', target.anchor)
  } else if (target.kind === 'asset') {
    token.attrSet('href', target.url)
    token.attrSet('data-wiki-image-link', target.url)
    token.attrSet('data-wiki-image-mime', target.mime)
  } else {
    token.attrSet('href', '#')
    token.attrSet('data-wiki-unavailable', target.display || (target.kind === 'blocked' ? '已阻止的危险链接' : raw))
    token.attrJoin('class', 'dsw-wiki-link-missing')
  }
  return self.renderToken(tokens, idx, options)
}

md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const raw = token.attrGet('src') ?? ''
  const target = resolveArticleHref(env.article, raw)
  const alt = self.renderInlineAsText(token.children || [], options, env)
  if (target.kind !== 'asset') {
    const unavailable = env.imageUnavailable || '图片不可用'
    return `<span class="dsw-wiki-image-missing" role="img" aria-label="${md.utils.escapeHtml(alt || unavailable)}">${md.utils.escapeHtml(unavailable)}：${md.utils.escapeHtml(alt || raw)}</span>`
  }
  const label = `${env.imagePreviewLabel || '查看图片：'}${alt || ''}`
  return `<button type="button" class="dsw-wiki-image-button" data-wiki-image-button aria-label="${md.utils.escapeHtml(label)}"><img class="dsw-wiki-img" src="${md.utils.escapeHtml(target.url)}" alt="${md.utils.escapeHtml(alt)}" loading="lazy" data-wiki-asset="${md.utils.escapeHtml(target.url)}"></button>`
}

md.renderer.rules.heading_open = (tokens, idx, options, env) => {
  const token = tokens[idx]
  const inline = tokens[idx + 1]
  const text = inline?.content ?? ''
  const base = slugifyHeading(text)
  const seen = env.anchorCounts.get(base) ?? 0
  env.anchorCounts.set(base, seen + 1)
  const id = seen === 0 ? base : `${base}-${seen + 1}`
  const level = Number(String(token.tag).replace(/^h/, '')) || 1
  env.headings.push({ id, text, level })
  token.attrSet('id', id)
  token.attrJoin('class', 'dsw-wiki-heading')
  return `<${token.tag}${md.renderer.renderAttrs(token)}>`
}

md.renderer.rules.fence = (tokens, idx, options, env) => {
  const token = tokens[idx]
  const info = String(token.info ?? '').trim()
  const lang = info.split(/\s+/)[0] || ''
  const safeLang = lang.replace(/[^\w#+.-]/g, '')
  const label = lang ? md.utils.escapeHtml(lang) : 'text'
  const copy = md.utils.escapeHtml(env.copyLabel || '复制')
  if (lang.toLowerCase() === 'mermaid') {
    return `<div class="dsw-wiki-code dsw-wiki-mermaid" data-wiki-mermaid><div class="dsw-wiki-code-head"><span class="dsw-wiki-code-lang">mermaid</span><span class="dsw-wiki-code-note">${md.utils.escapeHtml(env.mermaidNote || '离线架构图 · 可点节点跳源码')}</span><div class="dsw-wiki-mermaid-actions"><button type="button" class="dsw-wiki-copy" data-mermaid-toggle>查看源码</button><button type="button" class="dsw-wiki-copy" data-wiki-copy>${copy}</button></div></div><div class="dsw-wiki-mermaid-stage" data-mermaid-stage></div><pre class="dsw-wiki-mermaid-src"><code class="language-mermaid">${md.utils.escapeHtml(token.content)}</code></pre></div>`
  }
  const cls = safeLang ? ` class="language-${safeLang}"` : ''
  return `<div class="dsw-wiki-code"><div class="dsw-wiki-code-head"><span class="dsw-wiki-code-lang">${label}</span><button type="button" class="dsw-wiki-copy" data-wiki-copy>${copy}</button></div><pre><code${cls}>${md.utils.escapeHtml(token.content)}</code></pre></div>`
}

md.renderer.rules.table_open = () => '<div class="dsw-wiki-table-wrap"><table>'
md.renderer.rules.table_close = () => '</table></div>'

export function renderMarkdown(article, options = {}) {
  const env = {
    article,
    headings: [],
    anchorCounts: new Map(),
    copyLabel: options.copyLabel || '复制',
    mermaidNote: options.mermaidNote || '图表源码',
    imageUnavailable: options.imageUnavailable || '图片不可用',
    imagePreviewLabel: options.imagePreviewLabel || '查看图片：',
  }
  const html = md.render(String(article?.markdown ?? ''), env)
  return { html, headings: env.headings }
}
