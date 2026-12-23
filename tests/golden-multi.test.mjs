import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildSyntaxMap } from '../lib/deep-map.js'
import { scoreGolden, DEFAULT_DB, loadGolden } from './eval/myim/score.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

function listFiles(dir, rel = '', out = []) {
  for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const id = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) listFiles(dir, id, out)
    else if (entry.isFile()) out.push(id)
  }
  return out
}

async function buildFixture(name) {
  const dir = path.join(HERE, 'eval', 'fixtures', name)
  const files = listFiles(dir).filter((id) => id !== 'golden.json')
  const snapshot = { files: files.map((id) => ({ id, kind: 'source' })) }
  const getLines = async (id) => fs.readFileSync(path.join(dir, id), 'utf8').replace(/\r\n/g, '\n').split('\n').map((text, i) => ({ number: i + 1, text }))
  const tmp = await mkdtemp(path.join(tmpdir(), `dsh-golden-${name}-`))
  const dbPath = path.join(tmp, 'map.sqlite')
  const result = await buildSyntaxMap({ snapshot, getLines, dbPath })
  return { dbPath, result, cleanup: () => rm(tmp, { recursive: true, force: true }) }
}

test('示例项目 golden set has at least 10 questions and scores 100% on the built map', { skip: !fs.existsSync(DEFAULT_DB) }, () => {
  const golden = loadGolden()
  assert.ok(golden.questions.length >= 10, `expected >=10 golden questions, got ${golden.questions.length}`)
  const result = scoreGolden(DEFAULT_DB, golden)
  assert.equal(result.summary.nodeRecall, 1)
  assert.equal(result.summary.pathsFound, result.summary.pathsTotal)
  assert.equal(result.summary.noiseViolations, 0)
})

test('fixture fastapi-ts: cross-language route + config goldens resolve', async (t) => {
  const built = await buildFixture('fastapi-ts')
  t.after(built.cleanup)
  assert.ok(built.result.stats.httpContracts.routes >= 2)
  const golden = loadGolden(path.join(HERE, 'eval', 'fixtures', 'fastapi-ts', 'golden.json'))
  const result = scoreGolden(built.dbPath, golden)
  assert.equal(result.summary.nodeRecall, 1, JSON.stringify(result.questions.filter((q) => q.nodeRecall < 1)))
  assert.equal(result.summary.pathsFound, result.summary.pathsTotal, JSON.stringify(result.questions.map((q) => [q.id, q.paths])))
})

test('fixture go-http: Go import binding, route handler and JS fetch match', async (t) => {
  const built = await buildFixture('go-http')
  t.after(built.cleanup)
  const golden = loadGolden(path.join(HERE, 'eval', 'fixtures', 'go-http', 'golden.json'))
  const result = scoreGolden(built.dbPath, golden)
  assert.equal(result.summary.nodeRecall, 1, JSON.stringify(result.questions.filter((q) => q.nodeRecall < 1)))
  assert.equal(result.summary.pathsFound, result.summary.pathsTotal, JSON.stringify(result.questions.map((q) => [q.id, q.paths])))
})
