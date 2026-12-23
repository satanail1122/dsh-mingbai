import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, symlink, rm, readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createContentStore, parseMarkdownMeta } from '../lib/content.js'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-wiki-content-'))
  await mkdir(path.join(root, 'docs', 'nested'), { recursive: true })
  await mkdir(path.join(root, 'assets'), { recursive: true })
  await mkdir(path.join(root, 'repo', '.codewiki', 'modules'), { recursive: true })
  await mkdir(path.join(root, 'repo', '.codewiki', '_native-state'), { recursive: true })
  await writeFile(path.join(root, 'outside.md'), '# 外部文件\noutside secret')
  await writeFile(path.join(root, 'outside.png'), PNG)
  await writeFile(path.join(root, 'assets', 'pixel.png'), PNG)
  await writeFile(path.join(root, 'docs', 'guide.md'), [
    '# 指南',
    '',
    '先看 [API 参考](nested/api.md#细节) 和 ![示意图](../assets/pixel.png)。',
    '',
    '另见 [外部](../../outside.md)、[危险](javascript:alert(1))、[像素](../assets/pixel.png)。',
    '',
    '![越界](../../outside.png)',
    '',
  ].join('\n'))
  await writeFile(path.join(root, 'docs', 'nested', 'api.md'), [
    '---',
    'title: "API 参考"',
    'tags: [文档]',
    '---',
    '# 另一个标题',
    '',
    '这里是 API 细节，支持中文检索和 MixedCase。',
    '',
  ].join('\n'))
  await writeFile(path.join(root, 'docs', '.hidden.md'), '# 不应出现')
  await writeFile(path.join(root, 'repo', 'CodeWiki.md'), '# CodeWiki 总览\n\n项目说明。')
  await writeFile(path.join(root, 'repo', '.codewiki', 'modules', 'core.md'), [
    '---',
    'title: 核心模块',
    'source_files:',
    '  - src/core.js',
    '---',
    '# 核心模块',
    '',
    '见 [说明](other.md)。',
    '',
  ].join('\n'))
  await writeFile(path.join(root, 'repo', '.codewiki', '_native-state', 'secret.md'), '# 内部状态')
  await writeFile(path.join(root, 'repo', '.codewiki', 'modules', 'ignored.txt'), 'not markdown')
  try {
    await symlink(path.join(root, 'outside.md'), path.join(root, 'docs', 'escape.md'))
  } catch {}
  return root
}

test('parseMarkdownMeta reads frontmatter title and strips only frontmatter', () => {
  const parsed = parseMarkdownMeta('---\ntitle: \'我的 标题\'\n---\n# 正文标题\ncontent', 'fallback.md')
  assert.equal(parsed.title, '我的 标题')
  assert.equal(parsed.body, '# 正文标题\ncontent')
  const fallback = parseMarkdownMeta('no heading here', 'a/b/read me.md')
  assert.equal(fallback.title, 'read me')
})

test('content store indexes docs and CodeWiki, resolves safe links, searches and never reads outside roots', async (t) => {
  const root = await fixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = createContentStore({
    baseDir: root,
    sources: [
      { id: 'docs', kind: 'markdown', title: '工作文档', paths: ['docs'], assetPaths: ['assets'] },
      { id: 'cw', kind: 'codewiki', title: '代码文章', repoPath: 'repo' },
    ],
  })
  const index = await store.refresh()
  assert.deepEqual(index.sources.map((s) => [s.id, s.status, s.count]), [
    ['docs', 'ready', 2],
    ['cw', 'ready', 2],
  ])
  assert.equal(index.counts.docs, 2)
  assert.equal(index.counts.codewiki, 2)
  const docSource = index.sources.find((s) => s.id === 'docs')
  const docTitles = JSON.stringify(docSource.tree)
  assert.match(docTitles, /指南/)
  assert.doesNotMatch(docTitles, /不应出现|外部文件/)

  const guide = findArticle(index, 'guide')
  const api = findArticle(index, 'API 参考')
  const guideArticle = await store.getArticle(guide)
  assert.equal(guideArticle.title, '指南')
  assert.ok(guideArticle.links.some((l) => l.href === 'nested/api.md#细节' && l.kind === 'article' && l.articleId === api && l.anchor === '细节'))
  const image = guideArticle.links.find((l) => l.href === '../assets/pixel.png' && l.kind === 'asset')
  assert.ok(image)
  assert.equal(image.mime, 'image/png')
  assert.equal((await store.getAsset(image.assetId)).bytes.equals(PNG), true)
  assert.equal(guideArticle.links.find((l) => l.href === '../../outside.md').kind, 'unavailable')
  assert.equal(guideArticle.links.find((l) => l.href.startsWith('javascript:')).kind, 'blocked')
  assert.equal(guideArticle.links.find((l) => l.href === '../../outside.png').kind, 'unavailable')

  const apiArticle = await store.getArticle(api)
  assert.equal(apiArticle.title, 'API 参考')
  assert.equal(apiArticle.markdown.startsWith('# 另一个标题'), true)
  assert.equal(apiArticle.relativePath, 'nested/api.md')

  const cw = index.sources.find((s) => s.id === 'cw')
  const cwTitles = JSON.stringify(cw.tree)
  assert.match(cwTitles, /CodeWiki 总览/)
  assert.match(cwTitles, /核心模块/)
  assert.doesNotMatch(cwTitles, /内部状态|ignored/)
  const moduleArticle = await store.getArticle(findArticle(index, '核心模块'))
  assert.equal(moduleArticle.relativePath, '.codewiki/modules/core.md')
  assert.equal(moduleArticle.links.find((l) => l.href === 'other.md').kind, 'unavailable')

  assert.equal((await store.search('中文')).some((r) => r.id === api), true)
  assert.equal((await store.search('mixedcase')).some((r) => r.id === api), true)
  assert.equal((await store.search('中文 细节')).some((r) => r.id === api), true)
  assert.equal((await store.search('中文 不存在')).length, 0)
  assert.equal(store.getArticle('../outside.md'), null)
  assert.equal(await store.getAsset('not-an-id'), null)
  assert.equal(await store.getAsset('..%2Foutside.png'), null)
})

test('missing sources stay isolated and refresh reflects edited files', async (t) => {
  const root = await fixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = createContentStore({
    baseDir: root,
    sources: [
      { id: 'missing', kind: 'markdown', title: '不存在', paths: ['does-not-exist'] },
      { id: 'docs', kind: 'markdown', title: '工作文档', paths: ['docs'] },
    ],
  })
  const first = await store.refresh()
  assert.equal(first.sources[0].status, 'missing')
  assert.equal(first.sources[1].status, 'ready')
  const guide = findArticle(first, 'guide')
  await writeFile(path.join(root, 'docs', 'guide.md'), '# 指南新版\n\n新内容。\n')
  const second = await store.refresh()
  assert.equal((await store.getArticle(guide)).title, '指南新版')
  assert.match((await store.getArticle(guide)).markdown, /新内容/)
  assert.equal(await store.getArticle('gone'), null)
})

test('a single configured image file can be authorized, but replacing it with a symlink outside roots is refused', async (t) => {
  const root = await fixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = createContentStore({
    baseDir: root,
    sources: [{ id: 'docs', kind: 'markdown', title: '文档', paths: ['docs'], assetPaths: ['assets/pixel.png'] }],
  })
  const index = await store.refresh()
  const guide = await store.getArticle(findArticle(index, '指南'))
  const image = guide.links.find((link) => link.href === '../assets/pixel.png')
  assert.equal(image?.kind, 'asset')
  assert.ok(await store.getAsset(image.assetId))
  await rm(path.join(root, 'assets', 'pixel.png'))
  await symlink(path.join(root, 'outside.png'), path.join(root, 'assets', 'pixel.png'))
  assert.equal(await store.getAsset(image.assetId), null)
})

test('multiple Markdown roots keep separate trees even when root basenames repeat', async (t) => {
  const root = await fixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'other', 'docs', 'nested'), { recursive: true })
  await writeFile(path.join(root, 'docs', 'only-first.md'), '# 第一根文档')
  await writeFile(path.join(root, 'other', 'docs', 'only-second.md'), '# 第二根文档')
  await writeFile(path.join(root, 'other', 'docs', 'nested', 'api.md'), '# 另一个 API')
  const store = createContentStore({
    baseDir: root,
    sources: [{ id: 'docs', kind: 'markdown', title: '两处文档', paths: ['docs', 'other/docs'] }],
  })
  const index = await store.refresh()
  const tree = index.sources[0].tree
  const first = tree.find((node) => node.title === 'docs')
  const second = tree.find((node) => node.title === 'other·docs')
  assert.ok(first && second, 'two distinct named root folders exist')
  assert.equal(JSON.stringify(first.children).includes('第二根'), false)
  assert.equal(JSON.stringify(second.children).includes('第一根'), false)
  assert.ok(findArticle(first, '第一根文档'))
  assert.ok(findArticle(second, '第二根文档'))
  assert.equal(findArticle(first, '另一个 API'), null)
  assert.ok(findArticle(second, '另一个 API'))
})

function findArticle(node, needle) {
  if (node && !Array.isArray(node) && node.type === undefined && node.sources) {
    return findArticle(node.sources, needle)
  }
  if (node && !Array.isArray(node) && node.type === undefined && node.tree) {
    return findArticle(node.tree, needle)
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findArticle(item, needle)
      if (found) return found
    }
    return null
  }
  if (!node || typeof node !== 'object') return null
  if (node.type === 'article' && (node.relativePath?.includes(needle) || node.title.includes(needle))) return node.id
  if (node.children) return findArticle(node.children, needle)
  return null
}
