import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Runtime semantic-model override chosen from the UI (lives in the plugin data dir). */
export function semanticSettingsPath(dataDir) {
  return path.join(dataDir || path.join(os.homedir(), '.dsh', 'workspace-wiki-data'), 'semantic-settings.json')
}

export function readSemanticOverride(dataDir) {
  try {
    const parsed = JSON.parse(readFileSync(semanticSettingsPath(dataDir), 'utf8'))
    const model = typeof parsed?.model === 'string' && parsed.model.trim() ? parsed.model.trim() : 'auto'
    return { model }
  } catch { return { model: 'auto' } }
}

export function writeSemanticOverride(dataDir, model) {
  const target = semanticSettingsPath(dataDir)
  const value = String(model || 'auto').trim() || 'auto'
  try { mkdirSync(path.dirname(target), { recursive: true }) } catch {}
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(temp, JSON.stringify({ model: value }, null, 2), { mode: 0o600 })
  renameSync(temp, target)
  return { model: value }
}

/** Validate a requested model against the configured candidates or an existing local path. */
export function isValidSemanticModel(model, candidates = []) {
  const value = String(model || '').trim()
  if (!value) return false
  if (value === 'auto') return true
  if (candidates.some((c) => c && c.model === value)) return true
  // Local directory (or an HF repo id such as minishlab/blink-code-16M-int8).
  if (/^[\w.-]+\/[\w.-]+$/.test(value)) return true
  try { return existsSync(value) && path.isAbsolute(value) } catch { return false }
}
