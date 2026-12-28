/**
 * Lightweight, zero-dependency wiki plan (`mingbai.plan.yaml`) parser and store.
 * Lets users steer page outlines, canonical facts, module boundaries and
 * authoring notes before Wiki generation (analogous to Qoder's wiki_plan.yaml),
 * without adding heavy YAML dependencies or forcing writes into the user's repo.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

function stripQuotes(s) {
  const trimmed = String(s || '').trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

/** Parse the supported `mingbai.plan.yaml` subset into a normalized plan object. */
export function parseWikiPlanYaml(yamlText) {
  const plan = {
    title: '',
    audience: '',
    language: '',
    authoringNotes: '',
    canonicalFacts: [],
    focusModules: [],
    ignorePaths: [],
    outline: [],
  }
  const lines = String(yamlText || '').replace(/\r\n/g, '\n').split('\n')
  let section = ''
  let currentOutline = null

  for (const raw of lines) {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const indent = raw.length - raw.trimStart().length

    if (indent === 0) {
      currentOutline = null
      const kv = trimmed.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
      if (!kv) continue
      const [, key, rest] = kv
      section = key
      const value = stripQuotes(rest)
      if (['title', 'audience', 'language', 'authoringNotes'].includes(key) && value && value !== '|') {
        plan[key] = value
      }
      continue
    }

    if (section === 'authoringNotes') {
      plan.authoringNotes = plan.authoringNotes ? `${plan.authoringNotes}\n${trimmed}` : trimmed
      continue
    }

    if (['canonicalFacts', 'focusModules', 'ignorePaths'].includes(section)) {
      const item = trimmed.match(/^-\s+(.+)$/)
      if (item) plan[section].push(stripQuotes(item[1]))
      continue
    }

    if (section === 'outline') {
      const dash = trimmed.match(/^-\s+(.*)$/)
      if (dash) {
        currentOutline = { id: '', title: '', kind: 'module', parentId: '', moduleId: '', focus: '' }
        plan.outline.push(currentOutline)
        const inlineKv = dash[1].match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
        if (inlineKv) currentOutline[inlineKv[1]] = stripQuotes(inlineKv[2])
        else if (dash[1].trim()) currentOutline.title = stripQuotes(dash[1])
      } else if (currentOutline) {
        const kv = trimmed.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
        if (kv) currentOutline[kv[1]] = stripQuotes(kv[2])
      }
    }
  }
  plan.outline = plan.outline
    .filter((item) => item.id || item.title)
    .map((item, index) => ({
      id: item.id || `plan:page-${index + 1}`,
      title: item.title || item.id,
      kind: item.kind || 'module',
      parentId: item.parentId || '',
      moduleId: item.moduleId || '',
      focus: item.focus || '',
    }))
  return plan
}

/** Serialize a plan object back into clean human-editable YAML. */
export function serializeWikiPlanYaml(plan = {}) {
  const lines = ['# 明白 Wiki 生成规划（mingbai.plan.yaml）']
  if (plan.title) lines.push(`title: ${JSON.stringify(plan.title)}`)
  if (plan.audience) lines.push(`audience: ${plan.audience}`)
  if (plan.language) lines.push(`language: ${plan.language}`)
  if (Array.isArray(plan.focusModules) && plan.focusModules.length) {
    lines.push('focusModules:')
    for (const m of plan.focusModules) lines.push(`  - ${JSON.stringify(String(m))}`)
  }
  if (Array.isArray(plan.ignorePaths) && plan.ignorePaths.length) {
    lines.push('ignorePaths:')
    for (const p of plan.ignorePaths) lines.push(`  - ${JSON.stringify(String(p))}`)
  }
  if (Array.isArray(plan.canonicalFacts) && plan.canonicalFacts.length) {
    lines.push('canonicalFacts:')
    for (const f of plan.canonicalFacts) lines.push(`  - ${JSON.stringify(String(f))}`)
  }
  if (plan.authoringNotes) {
    lines.push('authoringNotes: |')
    for (const l of String(plan.authoringNotes).split('\n')) lines.push(`  ${l}`)
  }
  if (Array.isArray(plan.outline) && plan.outline.length) {
    lines.push('outline:')
    for (const o of plan.outline) {
      lines.push(`  - id: ${JSON.stringify(o.id)}`)
      lines.push(`    title: ${JSON.stringify(o.title)}`)
      if (o.kind) lines.push(`    kind: ${o.kind}`)
      if (o.parentId) lines.push(`    parentId: ${JSON.stringify(o.parentId)}`)
      if (o.moduleId) lines.push(`    moduleId: ${JSON.stringify(o.moduleId)}`)
      if (o.focus) lines.push(`    focus: ${JSON.stringify(o.focus)}`)
    }
  }
  return `${lines.join('\n')}\n`
}

/** Load plan from project root `mingbai.plan.yaml` (priority) or dataDir `<key>.plan.yaml`. */
export async function loadWikiPlan({ projectRoot = '', dataDir = '', key = '' } = {}) {
  const candidates = []
  if (projectRoot) candidates.push({ source: 'project', file: path.join(projectRoot, 'mingbai.plan.yaml') })
  if (dataDir && key) candidates.push({ source: 'dataDir', file: path.join(dataDir, `${key}.plan.yaml`) })
  for (const cand of candidates) {
    if (!existsSync(cand.file)) continue
    try {
      const yaml = await readFile(cand.file, 'utf8')
      return { exists: true, source: cand.source, file: cand.file, yaml, plan: parseWikiPlanYaml(yaml) }
    } catch {}
  }
  return { exists: false, source: 'default', file: dataDir && key ? path.join(dataDir, `${key}.plan.yaml`) : '', yaml: '', plan: parseWikiPlanYaml('') }
}

/** Save user-edited plan into plugin dataDir (never pollutes the user's git repo). */
export async function saveWikiPlan({ dataDir, key, yaml }) {
  await mkdir(dataDir, { recursive: true })
  const target = path.join(dataDir, `${key}.plan.yaml`)
  const text = String(yaml || '').slice(0, 60000)
  const parsed = parseWikiPlanYaml(text)
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, text, { mode: 0o600 })
  await rename(temp, target)
  return { saved: true, file: target, yaml: text, plan: parsed }
}
