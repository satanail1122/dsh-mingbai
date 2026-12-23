#!/usr/bin/env node
/** Build temporary deep maps for the three dataset-b repos so the map-aware re-ranker can be measured. */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { buildSyntaxMap, languageForFile } from '../../../lib/deep-map.js'

const REPOS = {
  workplace: '<fixture>/workplace',
  'dsh-code-review': '<workdir>/09-DSH自用插件/upstream/dsh-code-review',
  'dsh-doublecheck': '<workdir>/09-DSH自用插件/upstream/dsh-doublecheck',
}
const SKIP = /(^|\/)(\.git|node_modules|\.dsh-workspace-wiki|\.codewiki|\.project-compass|vendor|dist|build|coverage|__pycache__)(\/|$)/
function walk(root, rel = '', out = []) {
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const id = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) { if (!SKIP.test(id + '/')) walk(root, id, out); continue }
    if (!entry.isFile() || SKIP.test(id)) continue
    if (languageForFile(id) || id.endsWith('.qml')) out.push(id)
  }
  return out
}
const outDir = process.argv[2] || '/tmp/mingbai-semantic-maps'
await fsp.mkdir(outDir, { recursive: true })
for (const [name, root] of Object.entries(REPOS)) {
  const ids = walk(root)
  const snapshot = { files: ids.map((id) => ({ id, kind: 'source', loc: 0 })) }
  const getLines = async (id) => (await fsp.readFile(path.join(root, id), 'utf8')).replace(/\r\n/g, '\n').split('\n').map((text, i) => ({ number: i + 1, text }))
  const dbPath = path.join(outDir, `${name}.sqlite`)
  const t0 = Date.now()
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  console.log(name, 'files', ids.length, 'nodes', result.stats.nodes, 'edges', result.stats.edges, 'ms', Date.now() - t0)
}
