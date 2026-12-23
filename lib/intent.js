/**
 * 大白话意图识别（确定性、零 token 消耗）。
 * 只做「改写/排查/新增/删除/提问」+ 对象/症状/期望/范围 的粗分；识别不确定时
 * 返回 ambiguities，让 Agent 先问用户，而不是猜着改代码。
 */

const ACTION_RULES = [
  { action: 'remove', re: /删除|删掉|去掉|移除|隐藏|下掉|remove|delete/i },
  { action: 'add', re: /新增|添加|加上|增加|加一个|加个|实现|支持一下|add\b|implement/i },
  { action: 'change', re: /修改|改成|改为|调整|优化|重构|重命名|改名|换掉|改一下|改下|change|update|rename|refactor|replace/i },
  { action: 'fix', re: /修复|修好|修一下|修下|解决|排查|调试|fix\b|debug|不对|不生效|没反应|没效果|不工作|报错|错误|崩溃|闪退|失败|异常|丢失|卡住|打不开|无法|不能|不显示|不更新/i },
  { action: 'explain', re: /怎么|如何|为什么|是什么|在哪|哪里|哪个|解释|介绍|how\b|where\b|why\b|what\b|\?|？/i },
]
const SYMPTOM_RE = /不对|不生效|没反应|没效果|不工作|报错|错误|崩溃|闪退|失败|异常|丢失|卡住|打不开|无法|不能|不显示|不更新|重复|错位|乱码|很慢|很卡|闪|漏|hang|crash|error|wrong|broken|fail/i
const SCOPE_RULES = [
  { scope: '客户端', re: /前端|客户端|界面|页面|按钮|弹窗|窗口|qml|client-qt|桌面端/i },
  { scope: '服务端', re: /后端|服务端|接口|路由|api|server|数据库|sql/i },
  { scope: '文档', re: /文档|说明|readme|docs?/i },
  { scope: '测试', re: /测试|用例|test|spec/i },
]
const FILE_RE = /[\w./-]+\.(?:qml|ts|tsx|js|jsx|mjs|cjs|vue|py|go|cpp|cc|h|hpp|java|kt|rs|rb|php|cs|swift|md)\b/gi
const STOPWORDS = /请帮我|请帮忙|帮我|麻烦|请|我想|我要|希望|想要|能不能|可以|能否|一下|这个|那个|这里|那里|的时候|时候|的话|了|吗|呢|吧|啊|呀/g

function stripWords(text, patterns) {
  let out = text
  for (const re of patterns) out = out.replace(re, ' ')
  return out
}

export function parseIntent(input) {
  const raw = String(input || '').trim()
  const text = raw.slice(0, 4000)
  const actions = []
  for (const rule of ACTION_RULES) if (rule.re.test(text)) actions.push(rule.action)
  let action = actions[0] || 'unknown'
  // "怎么修复" is a fix request, not just a question.
  if (action === 'explain' && actions.includes('fix')) action = 'fix'
  if (action === 'explain' && actions.includes('add')) action = 'add'
  if (action === 'explain' && actions.includes('change')) action = 'change'
  if (action === 'explain' && actions.includes('remove')) action = 'remove'

  const symptom = (text.match(SYMPTOM_RE) || [''])[0]
  const desiredMatch = text.match(/(?:希望|想要|期望|应该|需要|改成|改为|让它|目标是|效果是|want|should|expect)[：:，,\s]*([^。；;\n]{1,80})/i)
  const desired = desiredMatch ? desiredMatch[1].trim() : ''
  const files = [...new Set((text.match(FILE_RE) || []).map((file) => file.replace(/^\.\//, '')))]
  const scopes = SCOPE_RULES.filter((rule) => rule.re.test(text)).map((rule) => rule.scope)
  const scope = scopes.length ? scopes.join(' / ') : ''

  // object: remove verbs/symptoms/filler, take the longest remaining chunk.
  let rest = stripWords(text, [FILE_RE, /https?:\/\/\S+/g, SYMPTOM_RE, /修复|修好|修一下|修下|解决|排查|调试|修改|改成|改为|调整|优化|重构|重命名|改名|换掉|新增|添加|加上|增加|加一个|加个|删除|删掉|去掉|移除|隐藏|实现|支持|解释|介绍/g, STOPWORDS, /为什么|怎么|如何|是什么|在哪|哪里|哪个/g, /[，,。.；;：:、！!？?（）()\[\]【】"“”'`]/g])
  const chunks = rest.split(/\s+/).filter((chunk) => chunk.length >= 2).sort((a, b) => b.length - a.length)
  const object = (chunks[0] || '').slice(0, 40)

  const ambiguities = []
  if (!text) ambiguities.push('没有收到问题描述')
  else {
    if (action === 'unknown') ambiguities.push('没识别到明确动作（是要修、要改、要加，还是只是问一下？）')
    if (!object && !files.length) ambiguities.push('没识别到要动的对象（哪一页、哪个按钮、哪个字段？）')
    if (actions.length > 1 && !(actions.includes('explain') && actions.length === 2)) ambiguities.push(`同时出现多个动作：${actions.join(' / ')}（想先做哪一个？）`)
    if (!scope && !files.length) ambiguities.push('范围不清：说到了客户端、服务端，还是整个项目？')
    if ((action === 'fix' || action === 'change') && /所有|全部|整个/.test(text) && !files.length) ambiguities.push('范围很大（"所有/全部/整个"）：建议先缩小到具体页面或功能')
    if (symptom && /偶尔|有时|有时候|偶现/.test(text)) ambiguities.push('问题偶现：需要补充复现步骤或日志，否则难以定位')
  }
  return {
    action,
    object,
    symptom,
    desired,
    scope,
    files,
    operations: actions,
    raw: text,
    ambiguous: ambiguities.length > 0,
    ambiguities,
  }
}
