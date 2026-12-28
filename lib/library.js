import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * The user's own project library. Config projects remain compatible seeds;
 * everything else is editable from the panel and never written into a project.
 */
export function createLibrary({ baseDir = process.cwd(), projects = [], dataDir } = {}) {
  const root = path.resolve(baseDir)
  const dir = path.resolve(dataDir || path.join(os.homedir(), '.dsh', 'workspace-wiki-data'))
  const file = path.join(dir, 'library.json')
  let state = { version: 1, projects: [], hidden: [], profiles: {}, notes: [] }
  const corruptFiles = []
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed?.version === 1) state = { ...state, ...parsed }
  } catch (error) {
    if (error?.code !== 'ENOENT' && existsSync(file)) {
      const kept = `${file}.corrupt-${Date.now()}`
      try { renameSync(file, kept); corruptFiles.push(kept) } catch { corruptFiles.push(file) }
    }
  }
  state.projects = Array.isArray(state.projects) ? state.projects : []
  state.profiles = state.profiles && typeof state.profiles === 'object' ? state.profiles : {}
  state.notes = Array.isArray(state.notes) ? state.notes : []
  state.hidden = Array.isArray(state.hidden) ? state.hidden : []
  const configSeeds = projects.filter((p) => p && p.id).map((p) => ({ id: String(p.id), title: String(p.title || p.id), path: String(p.path || ''), configured: true }))
  function persist() {
    mkdirSync(dir, { recursive: true })
    if (existsSync(file)) { try { copyFileSync(file, `${file}.bak`) } catch {} }
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(temp, JSON.stringify(state, null, 2), { mode: 0o600 })
    renameSync(temp, file)
  }
  function backupData(destinationDir) {
    if (typeof destinationDir !== 'string' || !destinationDir.trim()) throw new Error('请先选择一个用于保存备份的文件夹')
    const dest = path.resolve(destinationDir.trim().replace(/^~(?=$|\/)/, os.homedir()))
    if (!existsSync(dest) || !statSync(dest).isDirectory()) throw new Error('备份目标文件夹不存在')
    mkdirSync(dir, { recursive: true })
    const files = {}
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue
      const full = path.join(dir, name)
      if (!statSync(full).isFile()) continue
      files[name] = readFileSync(full, 'utf8')
    }
    if (!files['library.json']) files['library.json'] = JSON.stringify(state, null, 2)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const target = path.join(dest, `明白-backup-${stamp}.json`)
    const temp = `${target}.${process.pid}.tmp`
    const payload = JSON.stringify({ format: 'mingbai-backup', version: 1, createdAt: new Date().toISOString(), files }, null, 2)
    writeFileSync(temp, payload, { mode: 0o600 })
    renameSync(temp, target)
    return { backupFile: target, files: Object.keys(files).length }
  }
  function restoreData(sourceDir) {
    if (typeof sourceDir !== 'string' || !sourceDir.trim()) throw new Error('请先选择一个包含 明白-backup-*.json 的文件夹')
    const src = path.resolve(sourceDir.trim().replace(/^~(?=$|\/)/, os.homedir()))
    if (!existsSync(src) || !statSync(src).isDirectory()) throw new Error('恢复来源文件夹不存在')
    const candidates = readdirSync(src).filter((name) => /^明白-backup-.+\.json$/.test(name)).sort()
    if (!candidates.length) throw new Error('这个文件夹里没有找到备份文件（明白-backup-*.json）')
    let payload
    try { payload = JSON.parse(readFileSync(path.join(src, candidates.at(-1)), 'utf8')) } catch { throw new Error('备份文件无法读取，可能已经损坏') }
    if (payload?.format !== 'mingbai-backup' || payload.version !== 1 || !payload.files || typeof payload.files !== 'object') throw new Error('这不是有效的明白备份文件')
    mkdirSync(dir, { recursive: true })
    const restored = []
    for (const [name, content] of Object.entries(payload.files)) {
      if (!/^[A-Za-z0-9._-]+\.json$/.test(name) || name.includes('..')) continue
      if (typeof content !== 'string') continue
      const target = path.join(dir, name)
      if (existsSync(target)) { try { copyFileSync(target, `${target}.bak`) } catch {} }
      const temp = `${target}.${process.pid}.restore.tmp`
      writeFileSync(temp, content, { mode: 0o600 })
      renameSync(temp, target)
      restored.push(name)
    }
    if (restored.includes('library.json')) {
      try {
        const parsed = JSON.parse(readFileSync(file, 'utf8'))
        if (parsed?.version === 1) state = { version: 1, projects: [], hidden: [], profiles: {}, notes: [], ...parsed }
      } catch { throw new Error('恢复后个人库无法读取，请保留备份文件并重试') }
    }
    return { restored: restored.length, files: restored }
  }
  function list() {
    const merged = new Map(configSeeds.filter((p) => !state.hidden.includes(p.id)).map((p) => [p.id, p]))
    for (const p of state.projects) if (!state.hidden.includes(p.id) && !merged.has(p.id)) merged.set(p.id, p)
    return [...merged.values()]
  }
  function find(id) { return state.projects.find((p) => p.id === id) || configSeeds.find((p) => p.id === id) }
  function profile(id) {
    const p = state.profiles[id] || {}
    return { intent: '', goal: '', nonGoals: '', preferences: [], terms: [], audience: 'owner', ...p }
  }
  function notes(id) { return state.notes.filter((note) => note.projectId === id) }
  function addProject(input = {}) {
    if (typeof input.path !== 'string' || !input.path.trim()) throw new Error('请选择或填写项目文件夹路径')
    const abs = path.resolve(root, input.path.trim().replace(/^~(?=$|\/)/, os.homedir()))
    if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new Error('这个文件夹不存在，或不是普通文件夹')
    const real = path.resolve(abs)
    const absolute = path.resolve(abs)
    const existing = [...configSeeds, ...state.projects].find((p) => path.resolve(root, p.path) === real || path.resolve(root, p.path) === absolute)
    if (existing) {
      state.hidden = state.hidden.filter((id) => id !== existing.id)
      persist(); return { project: existing, existing: true }
    }
    const id = `mine-${createHash('sha1').update(real).digest('hex').slice(0, 10)}`
    const title = String(input.title || '').trim().slice(0, 80) || path.basename(real) || '我的项目'
    const project = { id, title, path: real, createdAt: new Date().toISOString() }
    state.projects.push(project)
    updateProject(id, input.profile || {})
    persist()
    return { project, existing: false }
  }
  function updateProject(id, patch = {}) {
    if (!list().some((p) => p.id === id)) throw new Error('未登记的项目')
    let truncated = false
    if (typeof patch.title === 'string' && patch.title.trim()) {
      if (patch.title.trim().length > 80) truncated = true
      const item = find(id)
      if (item && !item.configured) item.title = patch.title.trim().slice(0, 80)
    }
    const p = profile(id)
    if (typeof patch.intent === 'string') { if (patch.intent.length > 4000) truncated = true; p.intent = patch.intent.slice(0, 4000) }
    if (typeof patch.goal === 'string') { if (patch.goal.length > 4000) truncated = true; p.goal = patch.goal.slice(0, 4000) }
    if (typeof patch.nonGoals === 'string') { if (patch.nonGoals.length > 4000) truncated = true; p.nonGoals = patch.nonGoals.slice(0, 4000) }
    if (Array.isArray(patch.preferences)) { if (patch.preferences.length > 10 || patch.preferences.some((x) => String(x).length > 200)) truncated = true; p.preferences = patch.preferences.map((x) => String(x).slice(0, 200)).filter(Boolean).slice(0, 10) }
    if (Array.isArray(patch.terms)) { if (patch.terms.length > 30) truncated = true; p.terms = patch.terms.filter((x) => x && typeof x.myTerm === 'string' && x.myTerm.trim() && typeof x.actual === 'string' && x.actual.trim()).slice(0, 30).map((x) => ({ myTerm: x.myTerm.trim().slice(0, 80), actual: x.actual.trim().slice(0, 240) })) }
    if (typeof patch.contextEnabled === 'boolean') p.contextEnabled = patch.contextEnabled
    if (patch.audience === 'owner' || patch.audience === 'developer') p.audience = patch.audience
    state.profiles[id] = p
    persist()
    return { project: list().find((x) => x.id === id), profile: p, truncated }
  }
  function removeProject(id) {
    if (!find(id)) throw new Error('未登记的项目')
    if (!state.hidden.includes(id)) state.hidden.push(id)
    persist()
    return { removed: true }
  }
  /** Delete the user's Mingbai data for a project and remove it from the library.
   *  Source files are never touched here; callers purge derived files separately. */
  function purgeProject(id) {
    const project = find(id)
    if (!project) throw new Error('未登记的项目')
    const wasConfig = configSeeds.some((p) => p.id === id)
    if (wasConfig) { if (!state.hidden.includes(id)) state.hidden.push(id) }
    else state.projects = state.projects.filter((p) => p.id !== id)
    delete state.profiles[id]
    state.notes = state.notes.filter((n) => n.projectId !== id)
    persist()
    return { purged: true, projectId: id, hiddenOnly: wasConfig, title: project.title, path: project.path }
  }
  function addNote(projectId, input = {}) {
    if (!list().some((p) => p.id === projectId)) throw new Error('未登记的项目')
    const raw = String(input.text || '').trim()
    const truncated = raw.length > 8000
    const text = raw.slice(0, 8000)
    if (!text) throw new Error('请先写下一句想记住的话')
    const note = { id: `note-${randomUUID().slice(0, 8)}`, projectId, kind: ['decision', 'pitfall', 'idea'].includes(input.kind) ? input.kind : 'decision', title: String(input.title || text.split('\n')[0]).trim().slice(0, 120), text, createdAt: new Date().toISOString(), origin: 'manual' }
    state.notes.push(note); persist(); return { ...note, truncated }
  }
  function deleteNote(projectId, id) {
    const before = state.notes.length
    state.notes = state.notes.filter((note) => !(note.projectId === projectId && note.id === id))
    if (state.notes.length === before) throw new Error('笔记不存在')
    persist(); return { deleted: true }
  }
  function brief(projectId) {
    const p = list().find((x) => x.id === projectId)
    if (!p) return ''
    const info = profile(projectId)
    const lines = [`项目：${p.title}`]
    if (info.intent) lines.push(`用户希望它是：${info.intent}`)
    if (info.goal) lines.push(`当前最重要目标：${info.goal}`)
    if (info.nonGoals) lines.push(`不要做：${info.nonGoals}`)
    if (info.preferences.length) lines.push(`解释偏好：${info.preferences.join('；')}`)
    if (info.terms.length) lines.push(`用户叫法：${info.terms.map((x) => `${x.myTerm} → ${x.actual}`).join('；')}`)
    const ns = notes(projectId).slice(-8)
    if (ns.length) lines.push(`个人确认笔记：\n${ns.map((n) => `- [${n.kind}] ${n.title}: ${n.text.slice(0, 300)}`).join('\n')}`)
    return lines.join('\n')
  }
  return { list, profile, notes, addProject, updateProject, removeProject, purgeProject, addNote, deleteNote, brief, getProfile: profile, backupData, restoreData, file, dir, corruptFiles }
}
