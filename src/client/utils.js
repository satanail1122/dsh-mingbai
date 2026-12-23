export const API = '/api/dsh-workspace-wiki'

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export async function apiFetch(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  })
  let body = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) {
    throw new ApiError(body?.error || `HTTP ${response.status}`, response.status, body?.code)
  }
  return body
}

export function flattenArticles(nodes, output = []) {
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node) continue
    if (node.type === 'article') output.push(node)
    if (node.type === 'folder') flattenArticles(node.children, output)
  }
  return output
}

export function formatDate(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date)
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ')
  }
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`
  return `${(value / 1024 / 1024).toFixed(1)} MiB`
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text))
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = String(text)
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      return ok
    } catch {
      return false
    }
  }
}

export function kindLabelKey(kind) {
  switch (kind) {
    case 'source': return 'kindSource'
    case 'test': return 'kindTest'
    case 'docs': return 'kindDocs'
    case 'config': return 'kindConfig'
    case 'mixed': return 'kindMixed'
    case 'infra': return 'kindInfra'
    case 'generated': return 'kindGenerated'
    default: return null
  }
}

export function riskLabelKey(risk) {
  if (risk === 'high') return 'riskHigh'
  if (risk === 'medium') return 'riskMedium'
  return 'riskLow'
}

export function confidenceKey(confidence) {
  if (confidence === 'high') return 'confidenceHigh'
  if (confidence === 'low') return 'confidenceLow'
  return 'confidenceMedium'
}

/** Display name for a folder chosen with the native picker; accepts POSIX and Windows paths. */
export function folderNameFromPath(value) {
  const parts = String(value || '').replace(/[\\/]+$/, '').split(/[\\/]/).filter(Boolean)
  return parts.at(-1) || ''
}
