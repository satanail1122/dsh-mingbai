/**
 * Fully offline Mermaid renderer (`securityLevel: 'strict'`, zero CDN) with
 * click-to-source navigation: clicking any diagram node whose label matches a
 * real file, module or symbol in the repository jumps straight to that code.
 */
import mermaid from 'mermaid'

let seq = 0
let lastTheme = ''

function detectDark() {
  try {
    const html = document.documentElement
    const themeAttr = (html.getAttribute('data-theme') || html.className || '').toLowerCase()
    if (/dark/.test(themeAttr)) return true
    if (/light/.test(themeAttr)) return false
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches === true
  } catch {
    return false
  }
}

function ensureInit() {
  const theme = detectDark() ? 'dark' : 'default'
  if (lastTheme === theme) return
  lastTheme = theme
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme,
    flowchart: { useMaxWidth: true, htmlLabels: false },
    sequence: { useMaxWidth: true },
  })
}

function buildNavLookup(snapshot) {
  const byFile = new Map()
  const byBase = new Map()
  const byModule = new Map()
  const bySymbol = new Map()
  if (!snapshot) return { byFile, byBase, byModule, bySymbol }
  for (const file of snapshot.files || []) {
    byFile.set(file.id.toLowerCase(), file.id)
    const base = file.id.split('/').pop()?.toLowerCase()
    if (base) {
      if (!byBase.has(base)) byBase.set(base, file.id)
      else byBase.set(base, null) // ambiguous basename: do not guess
    }
  }
  for (const mod of snapshot.modules || []) {
    byModule.set(mod.id.toLowerCase(), mod.id)
    if (mod.name) byModule.set(mod.name.toLowerCase(), mod.id)
  }
  for (const sym of snapshot.symbols || []) {
    const key = String(sym.name || '').toLowerCase()
    if (!key || key.length < 3) continue
    if (!bySymbol.has(key)) bySymbol.set(key, { fileId: sym.fileId, line: sym.line || 1 })
    else bySymbol.set(key, null)
  }
  return { byFile, byBase, byModule, bySymbol }
}

function resolveLabelTarget(rawLabel, lookup) {
  const text = String(rawLabel || '').trim()
  if (!text) return null
  const tokens = [text, ...text.split(/[\s:()[\]{},·—-]+/).filter((t) => t.length >= 2)]
  for (const tok of tokens) {
    const lower = tok.toLowerCase()
    if (lookup.byFile.has(lower)) return { kind: 'source', fileId: lookup.byFile.get(lower), line: 1 }
    if (lookup.byBase.get(lower)) return { kind: 'source', fileId: lookup.byBase.get(lower), line: 1 }
    if (lookup.byModule.has(lower)) return { kind: 'module', moduleId: lookup.byModule.get(lower) }
    if (lookup.bySymbol.get(lower)) {
      const hit = lookup.bySymbol.get(lower)
      return { kind: 'source', fileId: hit.fileId, line: hit.line }
    }
  }
  return null
}

function attachClickTargets(svgEl, { snapshot, projectId, navigate }) {
  if (!svgEl || !navigate || !projectId || !snapshot) return
  const lookup = buildNavLookup(snapshot)
  const nodes = svgEl.querySelectorAll('g.node, g.cluster, g.actor')
  for (const g of nodes) {
    const label = g.textContent?.trim() || ''
    const target = resolveLabelTarget(label, lookup)
    if (!target) continue
    g.classList.add('dsw-mermaid-clickable')
    g.setAttribute('tabindex', '0')
    g.setAttribute('role', 'button')
    const tip = target.kind === 'module' ? `点击打开模块 ${target.moduleId}` : `点击跳转源码 ${target.fileId}:${target.line}`
    g.setAttribute('aria-label', tip)
    const open = (event) => {
      event.stopPropagation()
      if (target.kind === 'module') navigate({ kind: 'repo', projectId, page: 'module', moduleId: target.moduleId })
      else navigate({ kind: 'repo', projectId, page: 'source', fileId: target.fileId, line: target.line })
    }
    g.addEventListener('click', open)
    g.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(event) }
    })
  }
}

function mountSafeSvg(stageEl, svgMarkup) {
  const doc = new DOMParser().parseFromString(String(svgMarkup || ''), 'image/svg+xml')
  const svg = doc.documentElement
  if (!svg || svg.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    throw new Error('SVG 解析失败')
  }
  for (const bad of svg.querySelectorAll('script, foreignObject, iframe, object, embed')) bad.remove()
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      const val = String(attr.value || '').trim().toLowerCase()
      if (name.startsWith('on') || val.startsWith('javascript:')) el.removeAttribute(attr.name)
    }
  }
  const imported = document.importNode(svg, true)
  stageEl.replaceChildren(imported)
  return imported
}

/**
 * Hydrate all `[data-wiki-mermaid]` blocks inside a rendered Markdown container.
 * Safe to call repeatedly; gracefully falls back to source view on syntax error.
 */
export async function hydrateMermaidBlocks(containerEl, { snapshot = null, projectId = '', navigate = null } = {}) {
  if (!containerEl) return
  const blocks = [...containerEl.querySelectorAll('[data-wiki-mermaid]')]
  if (!blocks.length) return
  ensureInit()
  for (const block of blocks) {
    const codeEl = block.querySelector('code.language-mermaid')
    const stageEl = block.querySelector('[data-mermaid-stage]')
    const toggleBtn = block.querySelector('[data-mermaid-toggle]')
    if (!codeEl || !stageEl) continue
    const source = codeEl.textContent || ''
    if (!source.trim()) continue
    if (toggleBtn && !toggleBtn.dataset.bound) {
      toggleBtn.dataset.bound = '1'
      toggleBtn.addEventListener('click', () => {
        const showSrc = block.classList.toggle('is-source')
        toggleBtn.textContent = showSrc ? '查看图表' : '查看源码'
      })
    }
    const id = `dsw-mmd-${Date.now()}-${++seq}`
    try {
      const { svg } = await mermaid.render(id, source)
      const svgEl = mountSafeSvg(stageEl, svg)
      block.classList.add('is-rendered')
      block.classList.remove('is-error', 'is-source')
      if (toggleBtn) toggleBtn.textContent = '查看源码'
      attachClickTargets(svgEl, { snapshot, projectId, navigate })
    } catch (error) {
      stageEl.textContent = `图表渲染失败（已自动回退源码显示）：${error?.message || '语法暂不支持'}`
      block.classList.add('is-error', 'is-source')
      block.classList.remove('is-rendered')
    }
  }
}
