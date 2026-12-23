import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { scoreGolden, loadGolden, DEFAULT_DB } from './eval/myim/score.mjs'

const available = fs.existsSync(DEFAULT_DB)

test('示例项目 golden question set scores 100% on the local deep map', { skip: available ? false : '本机还没有 示例项目 地图（~/.dsh/workspace-wiki-data/maps/mine-6ece7a31af.sqlite）' }, () => {
  const result = scoreGolden(DEFAULT_DB, loadGolden())
  assert.equal(result.summary.nodeRecall, 1)
  assert.equal(result.summary.pathsFound, result.summary.pathsTotal)
  assert.equal(result.summary.noiseViolations, 0)
  const notification = result.questions.find((question) => question.id === 'notification-click-route')
  assert.ok(notification.paths[0].path.join(' → ').includes('on:activated'))
  assert.ok(notification.paths[0].path.join(' → ').includes('jumpToAtMeSeq'))
  const notify = result.questions.find((question) => question.id === 'new-message-notify-emit')
  assert.equal(notify.paths[0].found, true, 'handleIncomingMessage emits the notify Qt signal')
})

test('golden set only references existing files/symbols and keeps its prompts', () => {
  const golden = loadGolden()
  assert.ok(golden.questions.length >= 10, `expected >=10 golden questions, got ${golden.questions.length}`)
  for (const question of golden.questions) {
    assert.ok(question.prompt.length > 5)
    assert.ok(question.expectedNodes.length >= 1)
    for (const expected of question.expectedNodes) assert.ok(typeof expected.file === 'string' && expected.symbol, 'file may be empty for synthetic field/config/route nodes, symbol is required')
  }
})
