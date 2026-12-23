import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

test('context injection remains a dynamic systemPrompt section (rebuild-safe after compaction)', () => {
  const source = fs.readFileSync(path.join(HERE, '..', 'lib', 'context.js'), 'utf8')
  assert.match(source, /name: 'mingbai:personal-project'/)
  assert.match(source, /text: \(\) => briefFor\(/)
  assert.match(source, /name: 'mingbai:auto-route'/)
  assert.match(source, /text: \(\) => autoRouteFor\(/)
  assert.match(source, /slice\(0, 1800\)/)
})

test('compaction compatibility policy doc records the contract for a future context compressor', () => {
  const doc = fs.readFileSync(path.join(HERE, '..', 'docs', 'context-compression-compat.md'), 'utf8')
  for (const needle of ['compaction', 'mingbai:personal-project', 'workspace_wiki_locate', 'workspace_wiki_search_code', '重新调工具', '不可信', 'dsh-compaction-tool-result-pruner']) {
    assert.ok(doc.includes(needle), `compat doc must mention: ${needle}`)
  }
})
