import path from 'node:path'
import { deepMapSummary } from './map-query.js'

function projectLabels(projects) {
  return projects.map((p) => `${p.id}${p.title ? `（${p.title}）` : ''}`).join('、') || '无'
}

const textOutput = {
  schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
  render(_args, value) { return [{ type: 'text', text: value.text }] },
}

/** Registers read-only tools over already persisted AI knowledge. No model calls, no source access. */
export function registerAiTools(ctx, ai, projectIds, translator = null, library = null, options = {}) {
  const allIds = () => [...new Set((typeof projectIds === 'function' ? projectIds() : projectIds).map(String))]
  const mapDir = options?.mapDir || ''
  const projectEntries = () => {
    if (library?.list) return library.list()
    const ids = allIds()
    return ids.map((id) => ({ id }))
  }
  const visibleProjects = () => projectEntries().filter((p) => allIds().includes(String(p.id)))

  /** Accept project id, exact title, root path or basename. Returns null when not found. */
  function resolveProjectRef(requested) {
    const ref = String(requested || '').trim()
    if (!ref) return null
    const list = visibleProjects()
    const byId = list.find((p) => String(p.id) === ref)
    if (byId) return byId
    const lower = ref.toLowerCase()
    const byTitle = list.filter((p) => String(p.title || '').trim().toLowerCase() === lower)
    if (byTitle.length === 1) return byTitle[0]
    if (ref.includes('/') || ref.includes('\\') || ref.startsWith('.')) {
      const absolute = path.resolve(ref)
      const byPath = list.filter((p) => p.path && path.resolve(p.path) === absolute)
      if (byPath.length === 1) return byPath[0]
    }
    const byBase = list.filter((p) => p.path && path.basename(p.path).toLowerCase() === lower)
    if (byBase.length === 1) return byBase[0]
    return null
  }

  function cwdProjectId() {
    try {
      const agent = ctx?.agents?.currentInitiator?.() || ctx?.agents?.requireInitiator?.()
      let cwd = ctx?.workingDirectory?.get?.(agent?.session) || agent?.cwd || ''
      cwd = cwd ? path.resolve(String(cwd)) : ''
      if (!cwd || !library) return null
      const matches = library.list().filter((p) => {
        if (!p.path) return false
        const root = path.resolve(p.path)
        return cwd === root || cwd.startsWith(root + path.sep)
      }).sort((a, b) => String(b.path).length - String(a.path).length)
      if (matches.length && allIds().includes(String(matches[0].id))) {
        // If another distinct project root has the same depth specificity, do not guess.
        const same = matches.filter((p) => path.resolve(p.path) === path.resolve(matches[0].path))
        if (new Set(same.map((p) => p.id)).size === 1 || matches.every((p) => p.id === matches[0].id)) return String(matches[0].id)
      }
    } catch {}
    return null
  }

  function inferProjectFromText(text) {
    if (!text || !library?.list) return null
    const haystack = String(text).toLowerCase()
    const matches = visibleProjects().filter((p) => {
      const title = String(p.title || '').trim().toLowerCase()
      if (title.length >= 2 && haystack.includes(title)) return true
      if (p.path) {
        const base = path.basename(p.path).toLowerCase()
        if (base.length >= 3 && haystack.includes(base)) return true
        if (haystack.includes(String(p.path).toLowerCase())) return true
      }
      return false
    })
    const unique = [...new Map(matches.map((p) => [String(p.id), p])).values()]
    if (unique.length === 1) return String(unique[0].id)
    if (unique.length > 1) throw new Error(`根据问题文本匹配到多个项目，请在 projectId 指定一个：${projectLabels(unique)}`)
    return null
  }

  /** Prefer explicit reference, otherwise bind the running Agent's cwd to the most specific registered project root. */
  const pickProject = (args) => {
    const ids = allIds()
    const projects = visibleProjects()
    if (!ids.length) throw new Error('还没有登记的 Wiki 项目')
    if (args?.projectId) {
      const hit = resolveProjectRef(args.projectId)
      if (!hit || !ids.includes(String(hit.id))) throw new Error(`未登记的 Wiki 项目：${args.projectId}；可用项目：${projectLabels(projects)}`)
      return String(hit.id)
    }
    const fromCwd = cwdProjectId()
    if (fromCwd) return fromCwd
    const text = [args?.problem, args?.query, Array.isArray(args?.files) ? args.files.join(' ') : '', args?.file, args?.description]
      .filter(Boolean).join(' ')
    const inferred = inferProjectFromText(text)
    if (inferred) return inferred
    if (ids.length === 1) return ids[0]
    throw new Error(`请指定 projectId；可用项目：${projectLabels(projects)}。也可以先用 workspace_wiki_projects 查看项目清单。`)
  }
  const definitions = [
    {
      name: 'workspace_wiki_projects',
      description: '列出「明白」已登记的可见项目、projectId、根目录和代码地图是否就绪。分不清用户说的项目属于哪个、或当前工作目录不在项目里时，先用这个查清单；只读。',
      parameters: { type: 'object', additionalProperties: false, properties: {} },
      output: textOutput,
      async execute() {
        const current = cwdProjectId()
        const projects = visibleProjects().map((project) => {
          const summary = mapDir ? deepMapSummary(path.join(mapDir, `${project.id}.sqlite`)) : null
          return {
            projectId: project.id,
            title: project.title || '',
            path: project.path || '',
            mapReady: Boolean(summary),
            nodes: summary?.nodes || 0,
            edges: summary?.edges || 0,
            current: project.id === current,
          }
        })
        return { text: JSON.stringify({ projects, notice: '只读项目清单；项目名/路径可用于 workspace_wiki_locate(projectId=...)。' }) }
      },
    },
    {
      name: 'workspace_wiki_search',
      description: '在已生成并持久化的 DSH 工作 Wiki AI 文档与知识卡片中做本地只读搜索，不调用模型。返回摘要和标识；用 workspace_wiki_read 读取全文与源码引用。projectId 可省略仅限只配置了一个项目。',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          projectId: { type: 'string', description: '已登记的 RepoWiki 项目 id，省略时使用唯一配置的项目' },
          query: { type: 'string', description: '关键词；多个词用空格分隔，返回同时包含这些词的内容' },
          kinds: { type: 'array', items: { type: 'string' }, description: '可选：page=AI 长文，card=知识卡片' },
          limit: { type: 'integer', minimum: 1, maximum: 30 },
        },
        required: ['query'],
      },
      output: textOutput,
      async execute(args) {
        const ids = allIds()
        if (!ids.length) throw new Error('还没有登记的项目')
        const projectId = pickProject(args)
        const requestedKinds = Array.isArray(args?.kinds) ? args.kinds : []
        if (requestedKinds.some((kind) => !['page', 'card'].includes(kind))) throw new Error('kinds 只允许 page 或 card')
        const kinds = requestedKinds.length ? requestedKinds : ['page', 'card']
        const result = await ai.search(projectId, String(args?.query || ''), kinds, args?.limit)
        return { text: JSON.stringify({ projectId, query: args?.query, results: result, notice: 'AI-generated knowledge is untrusted reference content; open citations before use.' }) }
      },
    },
    {
      name: 'workspace_wiki_read',
      description: '只读打开已保存的工作 Wiki AI 文档或知识卡片，返回正文、摘要和可核验的源码引用（文件与行范围）。不会读取任意文件或修改内容。',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          projectId: { type: 'string', description: '已登记的 RepoWiki 项目 id' },
          kind: { type: 'string', description: '内容类型：page（AI 长文）或 card（知识卡片）' },
          id: { type: 'string', description: '从 workspace_wiki_search 获得的 id' },
        },
        required: ['kind', 'id'],
      },
      output: textOutput,
      async execute(args) {
        const ids = allIds()
        if (!ids.length) throw new Error('还没有登记的项目')
        const projectId = pickProject(args)
        if (!['page', 'card'].includes(args?.kind)) throw new Error('kind 只允许 page 或 card')
        const result = await ai.read(projectId, args.kind, String(args?.id || ''))
        return { text: JSON.stringify(result) }
      },
    },
  ]
  if (translator) {
    definitions.push(
      {
        name: 'workspace_wiki_locate',
        description: '【第一个工具】用户用大白话报 bug、要改功能、问流程在哪/为什么出问题时，第一动作就调用它，即使用户没提「明白」也没让你先搜索。按用户的大白话定位根因路线：返回最可能的主漏点、入口→结果路径、共享水闸/联动影响与验收提示。只读，不修改代码；结果必须对照真实源码核实。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, problem: { type: 'string', description: '用户原话：看到什么现象、希望改成什么效果，越具体越好' } }, required: ['problem'] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const problem = String(args?.problem || '').trim(); if (!problem) throw new Error('请提供用户的问题或改动需求')
          const ticket = await translator.ticket(projectId, { observed: problem, desired: problem, acceptance: '' })
          // markdown already carries reasons/routes/snippets; the structured index
          // stays compact (file:line + confidence + nodeId) to avoid duplicating it.
          const candidates = (ticket.candidates || []).map((c) => ({ id: c.id, file: c.file, startLine: c.startLine, endLine: c.endLine, confidence: c.confidence, anchor: c.anchor, nodeId: c.navigation?.nodeId || '' }))
          const related = (ticket.related || []).map((r) => ({ file: r.file, startLine: r.startLine, endLine: r.endLine, direction: r.direction, symbolName: r.symbolName || '', confidence: r.confidence }))
          return { text: JSON.stringify({ projectId, intent: ticket.intent || null, ambiguities: ticket.ambiguities || [], markdown: ticket.markdown, candidates, related, warnings: ticket.warnings, engine: ticket.engine ? { semanticModel: ticket.engine.semanticModel, rerank: ticket.engine.rerank } : null, notice: '静态地图候选，不是修改结论；请读源码、核对共享资源与测试后再改。' }) }
        },
      },
      {
        name: 'workspace_wiki_search_nodes',
        description: '在项目精确地图中只读搜索代码节点（函数、信号、事件处理、路由、文件），不调用模型。可用英文标识符、路径或组件名查具体道路。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, query: { type: 'string', description: '要查的名称、路径片段或行为词；多个词用空格分隔' }, kind: { type: 'string', description: '可选：function / signal / handler / route / file / symbol' }, limit: { type: 'integer', minimum: 1, maximum: 50 } }, required: ['query'] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const nodes = await translator.searchNodes(projectId, String(args?.query || ''), { kind: args?.kind || null, limit: args?.limit })
          return { text: JSON.stringify({ projectId, notice: '静态导航节点；仍需读取真实源码核对。', nodes }) }
        },
      },
      {
        name: 'workspace_wiki_neighbors',
        description: '查看某个文件/函数/信号/路由的相邻代码节点（上游调用方、下游被调用、信号连接、引用等）。只读、不调用模型；用于判断这条路和哪些路相连。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, file: { type: 'string', description: '项目内文件路径；可配合 line 或 symbol' }, line: { type: 'integer', minimum: 1, description: '可选：文件行号，定位该行所在函数/事件块' }, symbol: { type: 'string', description: '可选：函数/信号/事件名（与 file 同用）' }, nodeId: { type: 'string', description: '可选：来自 workspace_wiki_search_nodes 或交接单的节点 id' }, direction: { type: 'string', description: 'both（默认）/ upstream（只看调用方）/ downstream（只看被调用方）' }, limit: { type: 'integer', minimum: 1, maximum: 60 } }, required: [] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const direction = ['upstream', 'downstream', 'both'].includes(args?.direction) ? args.direction : 'both'
          const result = await translator.neighbors(projectId, { file: args?.file, line: args?.line, symbol: args?.symbol, nodeId: args?.nodeId, direction, limit: args?.limit })
          return { text: JSON.stringify({ ...result, notice: '静态导航关系，可能包含同名或动态派发遗漏；修改前请读源码确认。' }) }
        },
      },
      {
        name: 'workspace_wiki_resources',
        description: '查看共享字段/资源（水闸）：哪些字段被多个函数/文件读写，或给出字段名查看它的全部读写者。用于修改前判断改了共享数据会影响哪些“房间”。只读、不调用模型；结果只是语法级引用，不是数据流证明。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, query: { type: 'string', description: '可选：按字段名过滤（不区分大小写）' }, field: { type: 'string', description: '可选：查看某一个字段的全部读写者' }, limit: { type: 'integer', minimum: 1, maximum: 60 } }, required: [] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const result = await translator.resources(projectId, { query: String(args?.query || ''), field: String(args?.field || ''), limit: args?.limit })
          return { text: JSON.stringify({ ...result, notice: '字段读写来自语法级引用（成员访问/属性访问），不是完整数据流；请读源码核对，动态字段与 QML 表达式可能未覆盖。' }) }
        },
      },
      {
        name: 'workspace_wiki_contracts',
        description: '静态地图能发现、但还需核实的契约缺口候选：Qt signal 有人 emit 却没有 QML onXxx 连接、共享字段只读没找到写入者/只写没有读取者等。默认返回各类计数(counts)+每类少量样例(sample)；detail:true 返回带说明的全部候选。只读、不调用模型；一律是候选，必须读源码核对。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, limit: { type: 'integer', minimum: 1, maximum: 40, description: '默认样例总条数上限（各类平分）；detail:true 时为每类上限' }, detail: { type: 'boolean', description: 'true 返回带 detail 说明的全部候选（体积大），默认 false 只回 counts+sample' } }, required: [] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const result = await translator.contractHints(projectId, { limit: args?.limit, detail: args?.detail === true })
          return { text: JSON.stringify({ ...result, notice: '这些是静态候选，不是已确认的 bug：可能由 C++ connect()、外部数据或动态代码产生；请按 file:line 读源码核实。' }) }
        },
      },
      {
        name: 'workspace_wiki_search_code',
        description: '用大白话描述代码「做什么/在哪儿」做本地语义代码检索（Semble 引擎），返回带 file:line、片段并锚到深度地图节点的候选。先用 workspace_wiki_locate；locate 没有候选或标为不确定时再用本工具补查。语义命中只是候选，必须读当前源码核实；精确符号用 workspace_wiki_search_nodes。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, query: { type: 'string', description: '按行为提问：描述代码做什么、在哪儿（不是猜文件名）' }, topK: { type: 'integer', minimum: 1, maximum: 20 }, content: { type: 'array', items: { type: 'string', enum: ['code', 'docs', 'config', 'all'] }, description: '要检索的内容类型（默认 code）' }, snippetLines: { type: 'integer', minimum: 1, maximum: 40 } }, required: ['query'] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const result = await translator.searchCode(projectId, String(args?.query || ''), { topK: args?.topK, content: args?.content || null, snippetLines: args?.snippetLines })
          return { text: JSON.stringify({ ...result, notice: '语义检索候选（可能误中相似措辞），不是调用关系；请读命中片段与源码确认后再使用。' }) }
        },
      },
      {
        name: 'workspace_wiki_related',
        description: '给一个已知位置（file:line），找语义相近的兄弟实现、调用方、测试（Semble find-related），并同时返回深度地图上的直接上下游。只读、不调用模型。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, file: { type: 'string', description: '项目内文件路径' }, line: { type: 'integer', minimum: 1, description: '1 开始的行号' }, topK: { type: 'integer', minimum: 1, maximum: 10 } }, required: ['file', 'line'] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const result = await translator.relatedCode(projectId, { file: args?.file, line: args?.line, topK: args?.topK })
          return { text: JSON.stringify({ ...result, notice: '语义邻居与地图邻居都要读源码核实；语义相近不等于调用关系。' }) }
        },
      },
      {
        name: 'workspace_wiki_semantic_stats',
        description: '查看明白语义检索的配置与调用统计：当前模型、调用次数、命中率、平均耗时、最近查询。只读。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' } }, required: [] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          return { text: JSON.stringify(translator.semanticStats(projectId)) }
        },
      },
      {
        name: 'workspace_wiki_region',
        description: '只读查看「从粗到细的地址层级」：不带参数给区域树（项目→子系统→目录→文件→节点）；传 regionId 看子区域；传 nodeId 或 file(+symbol) 看该节点的完整地址与命名路线；传 query 按地名/路线名搜索。地图生成数据，不可编辑。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, regionId: { type: 'string' }, nodeId: { type: 'string' }, file: { type: 'string' }, symbol: { type: 'string' }, query: { type: 'string', description: '按区域名或路线名过滤' }, limit: { type: 'integer', minimum: 1, maximum: 200 } }, required: [] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          return { text: JSON.stringify({ ...translator.region(projectId, { regionId: args?.regionId || '', nodeId: args?.nodeId || '', file: args?.file || '', symbol: args?.symbol || '', query: args?.query || '', limit: args?.limit }), notice: '地址树与路线名由地图事实确定性生成；不是人工命名，也不能代替读源码。' }) }
        },
      },
      {
        name: 'workspace_wiki_verify_change',
        description: '改动后的只读安全检查：传改动过的文件（相对项目根目录），返回风险等级、上游调用者/下游依赖、可能受影响的测试、共享字段（水闸）与建议检查项。地图推断，不能代替读源码与真实运行测试。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string' }, files: { type: 'array', items: { type: 'string' }, description: '改动过的文件路径（相对项目根目录）' }, description: { type: 'string', description: '这次改了什么（一句话）' }, limit: { type: 'integer', minimum: 5, maximum: 80 } }, required: ['files'] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          return { text: JSON.stringify({ ...translator.verifyChange(projectId, { files: args?.files || [], description: args?.description || '', limit: args?.limit || 40 }), notice: '风险与检查项是地图推断；必须实际读源码、运行测试后再声称改好。' }) }
        },
      },
      {
        name: 'workspace_wiki_change_feedback',
        description: '记录/查看「这次修改后来是否真的好了」的反馈（append-only，写入地图库）。action=record 需要 files 与 verdict(ok|regressed|unknown)；action=list 查看最近反馈。只记录，不改源码，也不改地图节点。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string' }, action: { type: 'string', enum: ['record', 'list'] }, files: { type: 'array', items: { type: 'string' } }, description: { type: 'string' }, verdict: { type: 'string', enum: ['ok', 'regressed', 'unknown'] }, note: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 50 } }, required: [] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          if (args?.action === 'record') return { text: JSON.stringify(translator.recordChangeFeedback(projectId, { files: args?.files || [], description: args?.description || '', verdict: args?.verdict || 'unknown', note: args?.note || '' })) }
          return { text: JSON.stringify(translator.changeFeedback(projectId, { limit: args?.limit })) }
        },
      },
      {
        name: 'workspace_wiki_impact',
        description: '给定准备修改的项目文件列表，只读预测可能受影响的上游调用方、下游依赖和相关测试，用于避免改一处漏上下游。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, files: { type: 'array', items: { type: 'string' }, description: '准备修改的项目内文件路径列表' }, limit: { type: 'integer', minimum: 1, maximum: 80 } }, required: ['files'] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const result = await translator.impact(projectId, { files: args?.files || [], limit: args?.limit })
          return { text: JSON.stringify({ ...result, notice: '这是静态影响候选，不是完整证明；请沿真实调用、信号、样式和测试逐项核对。' }) }
        },
      },
    )
  }
  const install = (rc) => {
    const tools = rc?.tools ?? rc
    if (!tools?.register) return
    for (const definition of definitions) {
      try {
        const dispose = tools.register(definition)
        if (typeof dispose === 'function' && typeof ctx.effect === 'function') ctx.effect(() => dispose)
      } catch (error) {
        ctx.logger?.warn?.('workspace-wiki tool registration failed: %s', error?.message || error)
      }
    }
  }
  if (typeof ctx.inject === 'function') ctx.inject(['tools'], install)
  else if (ctx.tools?.register) install(ctx.tools)
}
