import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('built client ships data safety, ripple handoff, native picker, and the unified gradient system', async () => {
  const bundle = await readFile(path.join(root, 'client.js'), 'utf8')
  for (const needle of ['备份到…', '从备份恢复…', '删除这条笔记', '__DSH_DIRECTORY_PICKER__', '--mb-grad', '先不添加', '点击选择项目文件夹', '代码地图维护', '开始建立地图', '取消建图', '手动更新地图', '确认保存这次修改？', '确认保存我的说明书？', '要改先点这里', '地图、地名、节点是只读的']) {
    assert.ok(bundle.includes(needle), `built client.js must contain: ${needle}`)
  }
})

test('built client ships the project-first UX, delete entry, locate panel and model picker', async () => {
  const bundle = await readFile(path.join(root, 'client.js'), 'utf8')
  for (const needle of ['先选一个项目', '删除明白资料', '确认删除明白资料', '切换项目', '全部项目', '技术资料', '试试定位', '地图重排：', '语义模型：', '用哪个模型生成', '复制给助手的问法', '自动使用：已开启', '让编程助手自动使用明白', 'AGENTS.md', '没解析出的调用', '已收录源码文件', '不是有 3 万个文件没扫', '多数是系统/第三方库调用', '不是明白缺资料', '描述的是项目现状', '多数是超大文件只统计大小', '是项目本身可以补的配置，不是明白缺资料']) {
    assert.ok(bundle.includes(needle), `built client.js must contain: ${needle}`)
  }
})
