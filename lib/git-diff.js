/**
 * Safe Git baseline & diff inspection for precise Wiki incremental updates.
 * Uses `execFile('git', args)` exclusively (never a shell) and falls back
 * silently when the target folder is not a Git repository.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const TIMEOUT_MS = 3000

async function git(cwd, args) {
  const { stdout } = await execFileAsync('git', args, { cwd, timeout: TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 })
  return String(stdout || '')
}

/** Read current HEAD commit, branch and working-tree dirty files. */
export async function getGitHead(projectRoot) {
  if (!projectRoot) return { isGit: false, head: null, branch: null, dirtyFiles: [] }
  try {
    const head = (await git(projectRoot, ['rev-parse', 'HEAD'])).trim()
    const branch = (await git(projectRoot, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim()
    const statusRaw = await git(projectRoot, ['status', '--porcelain=v1', '-uall'])
    const dirtyFiles = statusRaw
      .split('\n')
      .map((line) => line.slice(3).trim())
      .filter(Boolean)
      .map((entry) => (entry.includes(' -> ') ? entry.split(' -> ').at(-1).trim() : entry))
      .map((entry) => entry.replace(/^"|"$/g, '').replace(/\\/g, '/'))
    return { isGit: true, head: head || null, branch: branch || null, dirtyFiles: [...new Set(dirtyFiles)] }
  } catch {
    return { isGit: false, head: null, branch: null, dirtyFiles: [] }
  }
}

/**
 * List files changed between `baselineCommit` and current working tree (HEAD + dirty files).
 * Returns `{ isGit: false }` for non-git projects or unreachable commits so callers fall back safely.
 */
export async function getChangedFilesSince(projectRoot, baselineCommit) {
  const state = await getGitHead(projectRoot)
  if (!state.isGit || !state.head) return { isGit: false, head: null, changedFiles: null, commitsBehind: 0 }
  if (!baselineCommit || !/^[0-9a-f]{7,40}$/i.test(String(baselineCommit))) {
    return { isGit: true, head: state.head, changedFiles: null, commitsBehind: 0 }
  }
  try {
    let diffFiles = []
    let commitsBehind = 0
    if (baselineCommit !== state.head) {
      const diffRaw = await git(projectRoot, ['diff', '--name-only', `${baselineCommit}..HEAD`])
      diffFiles = diffRaw.split('\n').map((s) => s.trim().replace(/\\/g, '/')).filter(Boolean)
      const countRaw = await git(projectRoot, ['rev-list', '--count', `${baselineCommit}..HEAD`])
      commitsBehind = Number.parseInt(countRaw.trim(), 10) || 0
    }
    const changedFiles = [...new Set([...diffFiles, ...state.dirtyFiles])].sort()
    return { isGit: true, head: state.head, branch: state.branch, changedFiles, commitsBehind }
  } catch {
    return { isGit: true, head: state.head, changedFiles: null, commitsBehind: 0 }
  }
}
