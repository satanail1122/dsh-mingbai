import fs from 'node:fs/promises'
import path from 'node:path'

const BEGIN = '<!-- MINGBAI-MAP:BEGIN -->'
const END = '<!-- MINGBAI-MAP:END -->'

/** True when a file carries the managed reminder block (used to keep the block itself from looking like a source change). */
export function containsMapReminder(text) { return String(text || '').includes(BEGIN) }

/** Returns the file content with the managed block removed, so 明白's own writes are invisible to change detection. */
export function stripMapReminder(text) {
  const value = String(text || '')
  const start = value.indexOf(BEGIN)
  const end = value.indexOf(END)
  if (start < 0 || end <= start) return value.trim()
  return (value.slice(0, start) + value.slice(end + END.length)).trim()
}

/**
 * Files that get the managed block after a successful map build.
 * AGENTS.md is created because DSH auto-loads it (default instruction-file
 * candidates are AGENTS.md and CLAUDE.md). CLAUDE.md is only synced when it
 * already exists. agent.md / project.md stay for backwards compatibility with
 * earlier 明白 versions and other tools that read them.
 */
const TARGETS = [
  { name: 'AGENTS.md', create: true },
  { name: 'CLAUDE.md', create: false },
  { name: 'agent.md', create: false },
  { name: 'project.md', create: false },
]

function blockFor({ projectId, title, revision, generatedAt, nodes, edges }) {
  return [
    BEGIN,
    '# 项目协作提醒',
    `## 本项目有「明白」代码地图（projectId: ${projectId}）`,
    `- 地图版本：${String(revision ?? 'local').slice(0, 16)} · 构建于 ${generatedAt} · ${title || projectId} · ${nodes} 个节点 / ${edges} 条关系。`,
    '- 若当前会话提供 `workspace_wiki_*` 工具（「明白」插件已启用）：用户问代码相关的事（报 bug、改功能、问流程或哪里有错）时，**第一步**先调用 `workspace_wiki_locate(problem=用户原话)`，无需用户提醒或提「明白」；再用 `workspace_wiki_neighbors` / `workspace_wiki_verify_change` 核对上下游、共享资源、历史回归与测试。字段读写先用 `workspace_wiki_resources`；信号/契约先用 `workspace_wiki_contracts`；locate 不确定时再用 `workspace_wiki_search_code` / `search_nodes` / `wiki` / grep 补查；发现新踩坑规律可用 `workspace_wiki_propose_knowledge` 提交待审草稿。',
    '- 线索是静态地图候选，不等于事实；修改前必须读真实源码确认。若地图过期或改动跨接口，提醒用户在「明白」里手动更新地图。不要手改地图内部文件。**若当前会话没有 workspace_wiki_* 工具，请忽略本段。**',
    END,
  ].join('\n')
}

async function findTarget(root, preferred) {
  try {
    const names = await fs.readdir(root)
    const existing = names.find((name) => name.toLowerCase() === preferred.toLowerCase())
    return existing || preferred
  } catch { return preferred }
}

async function readTarget(root, preferred) {
  const target = path.join(root, await findTarget(root, preferred))
  try { return { target, original: await fs.readFile(target, 'utf8'), exists: true } } catch (error) {
    if (error.code === 'ENOENT') return { target, original: '', exists: false }
    throw error
  }
}

async function replaceBlock(target, original, next) {
  if (original) {
    const backup = `${target}.mingbai-before-map.bak`
    try { await fs.access(backup) } catch { await fs.copyFile(target, backup) }
  }
  const temp = `${target}.mingbai-${process.pid}.tmp`
  await fs.writeFile(temp, next, 'utf8')
  await fs.rename(temp, target)
}

/**
 * Inserts or refreshes a small managed reminder block. Everything outside the
 * block is preserved byte-for-byte. First edit keeps a one-time backup.
 */
export async function installMapReminder({ projectRoot, projectId, title = '', revision = '', generatedAt = new Date().toLocaleString('zh-CN'), nodes = 0, edges = 0 }) {
  if (!projectRoot) return []
  const block = blockFor({ projectId, title, revision, generatedAt, nodes, edges })
  const results = []
  for (const { name: preferred, create } of TARGETS) {
    const { target, original, exists } = await readTarget(projectRoot, preferred)
    if (!exists && !create) continue
    const start = original.indexOf(BEGIN); const end = original.indexOf(END)
    let next
    if (start >= 0 && end > start) next = original.slice(0, start) + block + original.slice(end + END.length)
    // Everything 明白 owns stays inside the markers, so stripping the block leaves
    // exactly the user's own content (empty for a file only we created).
    else next = original ? `${original}${original.endsWith('\n') ? '\n' : '\n\n'}${block}\n` : `${block}\n`
    if (next === original) { results.push({ file: path.basename(target), changed: false }); continue }
    await replaceBlock(target, original, next)
    results.push({ file: path.basename(target), changed: true })
  }
  return results
}

/**
 * Removes the managed reminder block we previously inserted, leaving the rest
 * of the file as-is. Used when the user deletes a project's Mingbai data.
 */
export async function removeMapReminder({ projectRoot }) {
  if (!projectRoot) return []
  const results = []
  for (const { name: preferred } of TARGETS) {
    const { target, original, exists } = await readTarget(projectRoot, preferred)
    if (!exists) continue
    const start = original.indexOf(BEGIN); const end = original.indexOf(END)
    if (start < 0 || end <= start) continue
    let next = original.slice(0, start) + original.slice(end + END.length)
    next = next.replace(/\s+$/, '')
    const backup = `${target}.mingbai-before-map.bak`
    if (!next) {
      await fs.unlink(target).catch(() => {})
      await fs.unlink(backup).catch(() => {})
      results.push({ file: path.basename(target), changed: true, removed: true })
      continue
    }
    const temp = `${target}.mingbai-${process.pid}.tmp`
    await fs.writeFile(temp, `${next}\n`, 'utf8')
    await fs.rename(temp, target)
    await fs.unlink(backup).catch(() => {})
    results.push({ file: path.basename(target), changed: true, removed: false })
  }
  return results
}
