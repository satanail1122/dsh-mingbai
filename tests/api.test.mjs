import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import { createContentStore } from '../lib/content.js'
import { createRepoWiki } from '../lib/repowiki.js'
import { createApiHandler, createRefreshRoute, API_PREFIX } from '../lib/api.js'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

async function setup(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-wiki-api-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'docs'), { recursive: true })
  await mkdir(path.join(root, 'demo', 'app'), { recursive: true })
  await writeFile(path.join(root, 'docs', 'hello.md'), '# 你好\n\n搜索关键字。\n\n![图](pixel.png)\n')
  await writeFile(path.join(root, 'docs', 'pixel.png'), PNG)
  await writeFile(path.join(root, 'demo', 'app', 'main.py'), 'def main():\n    return 1\n\nif __name__ == "__main__":\n    main()\n')
  const config = {
    baseDir: root,
    sources: [{ id: 'docs', kind: 'markdown', title: '文档', paths: ['docs'], assetPaths: ['docs'] }],
    projects: [{ id: 'demo', title: '演示项目', path: 'demo' }],
  }
  const store = createContentStore(config)
  const repo = createRepoWiki(config)
  t.after(() => repo.stop())
  return { root, store, repo, call: createApiHandler({ store, repo }) }
}

function request(pathname, init) {
  return new Request(`http://127.0.0.1:64684${API_PREFIX}${pathname}`, init)
}

test('API serves index, article, asset, search and refuses bad requests', async (t) => {
  const { call } = await setup(t)
  const indexResponse = await call(request('/index'))
  assert.equal(indexResponse.status, 200)
  assert.equal(indexResponse.headers.get('cache-control'), 'no-store')
  const index = await indexResponse.json()
  assert.equal(index.counts.docs, 1)
  assert.equal(index.repofiles, undefined)
  assert.equal(index.repoWiki.projects[0].project.id, 'demo')
  const articleId = index.sources[0].tree[0].id
  const { article } = await (await call(request(`/article?id=${encodeURIComponent(articleId)}`))).json()
  assert.match(article.title, /你好/)
  const assetLink = article.links.find((link) => link.kind === 'asset')
  assert.ok(assetLink)
  const assetResponse = await call(new Request(`http://127.0.0.1:64684${assetLink.url}`))
  assert.equal(assetResponse.status, 200)
  assert.equal(assetResponse.headers.get('content-type'), 'image/png')
  assert.equal(assetResponse.headers.get('x-content-type-options'), 'nosniff')
  assert.equal((await assetResponse.arrayBuffer()).byteLength, PNG.length)
  const search = await (await call(request('/search?q=关键字'))).json()
  assert.ok(search.results.some((r) => r.title === '你好'))
  assert.equal((await call(request('/article?id=does-not-exist'))).status, 404)
  assert.equal((await call(request('/nope'))).status, 404)
  assert.equal((await call(request('/index', { method: 'POST' }))).status, 405)
  assert.equal((await call(request('/search?q=' + 'x'.repeat(201)))).status, 400)
})

test('RepoWiki endpoints start analysis lazily and return snapshot, source and search results', async (t) => {
  const { call, repo } = await setup(t)
  const initial = await (await call(request('/repowiki/snapshot?id=demo'))).json()
  assert.ok(['analyzing', 'ready'].includes(initial.status))
  await repo.analyze('demo')
  const ready = await (await call(request('/repowiki/snapshot?id=demo'))).json()
  assert.equal(ready.status, 'ready')
  assert.equal(ready.snapshot.project.id, 'demo')
  assert.ok(ready.snapshot.modules.some((m) => m.id === 'app'))
  const source = await (await call(request('/repowiki/source?project=demo&file=app/main.py&line=2'))).json()
  assert.ok(source.lines.some((line) => line.number === 2 && line.text.includes('return 1')))
  assert.equal((await call(request('/repowiki/source?project=demo&file=.env'))).status, 404)
  const search = await (await call(request('/search?q=main'))).json()
  assert.ok(search.results.some((r) => r.section === 'repowiki' && r.title === 'main'))
  const refresh = await call(request('/repowiki/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: 'demo' }),
  }))
  assert.equal(refresh.status, 202)
  await repo.analyze('demo')
  assert.equal((await call(request('/repowiki/snapshot?id=unknown'))).status, 404)
  assert.equal((await call(request('/repowiki/refresh', { method: 'POST', body: '{}' }))).status, 400)
})

test('refresh exact route accepts POST and validates method/body/errors', async (t) => {
  const { repo } = await setup(t)
  const route = createRefreshRoute({ repo })
  async function invoke(method, body) {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(body)])
    req.method = method
    let status
    let headers
    let output = ''
    const res = {
      writableEnded: false,
      writeHead(code, values) { status = code; headers = values },
      end(bytes) { this.writableEnded = true; output = bytes ? Buffer.from(bytes).toString('utf8') : '' },
    }
    await route(req, res)
    return { status, headers, body: output ? JSON.parse(output) : null }
  }
  const accepted = await invoke('POST', JSON.stringify({ projectId: 'demo' }))
  assert.equal(accepted.status, 202)
  assert.equal(accepted.headers['cache-control'], 'no-store')
  assert.ok(['analyzing', 'ready'].includes(accepted.body.status))
  await repo.analyze('demo')
  assert.equal(repo.getState('demo').status, 'ready')
  assert.equal((await invoke('GET')).status, 405)
  assert.equal((await invoke('POST', '{}')).status, 400)
  assert.equal((await invoke('POST', 'not json')).status, 400)
  assert.equal((await invoke('POST', JSON.stringify({ projectId: 'unknown' }))).status, 404)
  assert.equal((await invoke('POST', JSON.stringify({ projectId: 'x'.repeat(5000) }))).status, 413)
})
