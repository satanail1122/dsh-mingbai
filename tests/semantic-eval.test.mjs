import test from 'node:test'
import assert from 'node:assert/strict'
import { rangesOverlap, gradedRelevance, ndcgAtK, mrr, metricsForQuery, aggregate } from './eval/semantic/score.mjs'

test('semantic eval metrics: chunk overlap grading, nDCG and MRR math', () => {
  assert.equal(rangesOverlap(3, 8, 5, 10), true)
  assert.equal(rangesOverlap(3, 4, 5, 10), false)
  const positives = [{ file: 'a.ts', start_line: 1, end_line: 10, relevance: 2 }, { file: 'b.ts', start_line: 1, end_line: 5, relevance: 1 }]
  assert.equal(gradedRelevance({ file: 'a.ts', startLine: 8, endLine: 20 }, positives), 2)
  assert.equal(gradedRelevance({ file: 'c.ts', startLine: 1, endLine: 2 }, positives), 0)
  assert.equal(ndcgAtK([2, 1], [2, 1], 10), 1)
  assert.ok(ndcgAtK([2, 0], [2, 1], 10) < 1)
  assert.ok(ndcgAtK([0, 2], [2, 1], 10) < 1)
  assert.equal(mrr([0, 2]), 0.5)
  const metrics = metricsForQuery([
    { file: 'a.ts', startLine: 2, endLine: 3 },
    { file: 'a.ts', startLine: 12, endLine: 13 },
    { file: 'b.ts', startLine: 1, endLine: 2 },
  ], positives)
  assert.ok(metrics.ndcg10_graded > 0.9)
  assert.equal(metrics.file_hit5, 1)
  assert.equal(metrics.mrr_graded, 1)
  assert.ok(metrics.recall10_graded > 0)
  const agg = aggregate([metrics, metrics])
  assert.equal(agg.ndcg10_graded, Number(metrics.ndcg10_graded.toFixed(4)))
})
