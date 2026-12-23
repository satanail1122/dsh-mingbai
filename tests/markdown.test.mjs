import test from 'node:test'
import assert from 'node:assert/strict'

import { renderMarkdown, resolveArticleHref, slugifyHeading } from '../src/client/markdown.js'

const article = {
  links: [
    { href: 'nested/api.md#细节', kind: 'article', articleId: 'api-id', anchor: '细节' },
    { href: '../assets/pixel.png', kind: 'asset', assetId: 'asset-id', mime: 'image/png', url: '/api/dsw-wiki/asset?id=asset-id' },
    { href: 'javascript:alert(1)', kind: 'blocked' },
    { href: 'https://example.com/a', kind: 'external', url: 'https://example.com/a' },
    { href: '../../outside.md', kind: 'unavailable', reason: 'outside', display: '../../outside.md' },
  ],
}

test('resolveArticleHref matches encoded Markdown hrefs and never turns blocked links into clickable schemes', () => {
  assert.equal(resolveArticleHref(article, 'nested/api.md#%E7%BB%86%E8%8A%82').kind, 'article')
  assert.equal(resolveArticleHref(article, 'javascript:alert(1)').kind, 'blocked')
  assert.equal(resolveArticleHref(article, 'https://example.com/a').kind, 'external')
  assert.equal(resolveArticleHref(article, 'unknown.md').kind, 'unavailable')
})

test('renderMarkdown disables raw HTML, adds article/image hooks and renders tables and code copy controls', () => {
  const markdown = [
    '# 一级标题',
    '',
    '## 细节',
    '',
    '<script>alert(1)</script>',
    '',
    '[API](nested/api.md#细节) [外部](https://example.com/a) [危险](javascript:alert(1))',
    '',
    '![像素](../assets/pixel.png)',
    '',
    '| A | B |',
    '| - | - |',
    '| 1 | 2 |',
    '',
    '```js',
    'const a = "<tag>"',
    '```',
  ].join('\n')
  const result = renderMarkdown({ ...article, markdown })
  assert.equal(result.html.includes('<script>alert(1)</script>'), false)
  assert.match(result.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(result.html, /data-wiki-link="api-id"/)
  assert.match(result.html, /data-anchor="细节"/)
  assert.match(result.html, /id="细节"/)
  assert.match(result.html, /target="_blank"/)
  assert.match(result.html, /rel="noopener noreferrer"/)
  assert.doesNotMatch(result.html, /href="javascript:/)
  assert.match(result.html, /data-wiki-asset="\/api\/dsw-wiki\/asset\?id=asset-id"/)
  assert.match(result.html, /dsw-wiki-table-wrap/)
  assert.match(result.html, /data-wiki-copy/)
  assert.match(result.html, /&lt;tag&gt;/)
  assert.equal(result.headings.some((h) => h.id === '细节' && h.level === 2), true)
})

test('slugifyHeading is stable and supports Chinese while avoiding invalid characters', () => {
  assert.equal(slugifyHeading('细节'), '细节')
  assert.equal(slugifyHeading('A B / C?'), 'a-b-c')
  assert.equal(slugifyHeading('***'), 'section')
})
