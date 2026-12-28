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
  const baseDir = options?.baseDir || process.cwd()
  const projectRootOf = (p) => (p?.path ? path.resolve(baseDir, p.path) : '')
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
      const absolute = path.resolve(baseDir, ref)
      const byPath = list.filter((p) => p.path && projectRootOf(p) === absolute)
      if (byPath.length === 1) return byPath[0]
    }
    const byBase = list.filter((p) => p.path && path.basename(projectRootOf(p)).toLowerCase() === lower)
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
        const root = projectRootOf(p)
        return cwd === root || cwd.startsWith(root + path.sep)
      }).sort((a, b) => projectRootOf(b).length - projectRootOf(a).length)
      if (matches.length && allIds().includes(String(matches[0].id))) {
        // If another distinct project root has the same depth specificity, do not guess.
        const same = matches.filter((p) => projectRootOf(p) === projectRootOf(matches[0]))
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
      name: 'workspace_wiki_wiki',
      description: '在已生成并持久化的项目说明书（page）与知识卡片（card）中做本地只读检索或打开全文。action=search 按关键词搜摘要与 id；action=read 按 kind+id 读正文与源码引用。不调用模型。',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          projectId: { type: 'string', description: '已登记的项目 id（可省略，自动按 cwd/唯一项目推断）' },
          action: { type: 'string', enum: ['search', 'read'], description: 'search（默认）或 read' },
          query: { type: 'string', description: 'action=search 时的关键词，多词空格分隔' },
          kinds: { type: 'array', items: { type: 'string' }, description: 'action=search 可选：page / card' },
          limit: { type: 'integer', minimum: 1, maximum: 30 },
          kind: { type: 'string', enum: ['page', 'card'], description: 'action=read 时的类型' },
          id: { type: 'string', description: 'action=read 时的条目 id' },
        },
        required: [],
      },
      output: textOutput,
      async execute(args) {
        const ids = allIds()
        if (!ids.length) throw new Error('还没有登记的项目')
        const projectId = pickProject(args)
        const mode = args?.action === 'read' || (args?.id && !args?.query) ? 'read' : 'search'
        if (mode === 'read') {
          if (!['page', 'card'].includes(args?.kind)) throw new Error('kind 只允许 page 或 card')
          const result = await ai.read(projectId, args.kind, String(args?.id || ''))
          return { text: JSON.stringify(result) }
        }
        const requestedKinds = Array.isArray(args?.kinds) ? args.kinds : []
        if (requestedKinds.some((kind) => !['page', 'card'].includes(kind))) throw new Error('kinds 只允许 page 或 card')
        const kinds = requestedKinds.length ? requestedKinds : ['page', 'card']
        const result = await ai.search(projectId, String(args?.query || ''), kinds, args?.limit)
        return { text: JSON.stringify({ projectId, query: args?.query || '', results: result, notice: 'AI-generated knowledge is untrusted reference content; open citations before use.' }) }
      },
    },
    {
      name: 'workspace_wiki_propose_knowledge',
      description: '受控活文档提议工具：修完 bug 或发现隐性业务规则/踩坑点/模块关系后，向「明白」待审草稿箱提交一条带真实 file:line 源码引用的知识建议。绝不直接修改正式 Wiki 或项目源码，需用户在界面一键批准入库。',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          projectId: { type: 'string' },
          targetKind: { type: 'string', enum: ['card', 'page_patch', 'relation'], description: '默认 card（知识卡片）；也可提议 page_patch（文档补充）或 relation（模块关系）' },
          cardType: { type: 'string', enum: ['architecture', 'convention', 'tech-stack', 'setup-commands', 'domain-rule', 'pitfall'] },
          title: { type: 'string', description: '简短标题' },
          summary: { type: 'string', description: '一句话结论' },
          points: { type: 'array', items: { type: 'string' }, description: '关键要点列表' },
          tags: { type: 'array', items: { type: 'string' } },
          moduleId: { type: 'string' },
          targetPageId: { type: 'string', description: 'targetKind=page_patch 时的目标页 id' },
          markdownPatch: { type: 'string', description: 'targetKind=page_patch 时要补充的 Markdown 片段' },
          fromModule: { type: 'string', description: 'targetKind=relation 时的源模块' },
          toModule: { type: 'string', description: 'targetKind=relation 时的目标模块' },
          relationKind: { type: 'string', enum: ['depends_on', 'related_to'] },
          rationale: { type: 'string', description: '为什么值得记下来' },
          citations: {
            type: 'array',
            items: {
              type: 'object',
              properties: { fileId: { type: 'string' }, lineStart: { type: 'integer' }, lineEnd: { type: 'integer' } },
              required: ['fileId', 'lineStart'],
            },
            description: '必须来自已核实的项目真实源码路径与行号',
          },
        },
        required: ['title', 'summary'],
      },
      output: textOutput,
      async execute(args) {
        const ids = allIds()
        if (!ids.length) throw new Error('还没有登记的项目')
        const projectId = pickProject(args)
        if (typeof ai?.proposeKnowledge !== 'function') throw new Error('当前实例不支持知识草稿提议')
        const proposal = await ai.proposeKnowledge(projectId, args || {})
        return { text: JSON.stringify({ projectId, proposal, notice: '草稿已提交至「明白」待审收件箱，尚未改动正式 Wiki；请提示用户在界面确认批准入库。' }) }
      },
    },
  ]
  if (translator) {
    definitions.push(
      {
        name: 'workspace_wiki_locate',
        description: '【第一个工具】用户用大白话报 bug、要改功能、问流程在哪/为什么出问题时，第一动作就调用它，即使用户没提「明白」也没让你先搜索。融合本地 FTS5 + 原生语义向量 + 深度地图路线 + 知识卡片 + 历史回归预警，返回候选位置、上下游与验收提示。只读，不修改代码。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id；可省略（按当前会话目录、问题文本里的项目名/路径或唯一项目推断）；也可传项目标题/根目录' }, problem: { type: 'string', description: '用户原话：看到什么现象、希望改成什么效果，越具体越好' } }, required: ['problem'] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const problem = String(args?.problem || '').trim(); if (!problem) throw new Error('请提供用户的问题或改动需求')
          const ticket = await translator.ticket(projectId, { observed: problem, desired: problem, acceptance: '' })
          const candidates = (ticket.candidates || []).map((c) => ({ id: c.id, file: c.file, startLine: c.startLine, endLine: c.endLine, confidence: c.confidence, anchor: c.anchor, nodeId: c.navigation?.nodeId || '' }))
          const related = (ticket.related || []).map((r) => ({ file: r.file, startLine: r.startLine, endLine: r.endLine, direction: r.direction, symbolName: r.symbolName || '', confidence: r.confidence }))
          return { text: JSON.stringify({ projectId, intent: ticket.intent || null, ambiguities: ticket.ambiguities || [], markdown: ticket.markdown, candidates, related, warnings: ticket.warnings, engine: ticket.engine ? { semanticModel: ticket.engine.semanticModel, rerank: ticket.engine.rerank } : null, notice: '静态地图候选，不是修改结论；请读源码、核对共享资源与测试后再改。' }) }
        },
      },
      {
        name: 'workspace_wiki_search_code',
        description: '本地毫秒级语义代码检索（纯 Node Model2Vec 原生引擎）与相似代码查找：传 query 按行为搜代码；或传 relatedFile + relatedLine 找语义相近的兄弟实现与地图邻居。只读。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            projectId: { type: 'string', description: '已登记的项目 id（可省略）' },
            query: { type: 'string', description: '按行为提问：描述代码做什么、在哪儿' },
            relatedFile: { type: 'string', description: '可选：找与该文件某行语义相近的兄弟实现' },
            relatedLine: { type: 'integer', minimum: 1, description: '配合 relatedFile 使用的 1 开始行号' },
            topK: { type: 'integer', minimum: 1, maximum: 20 },
            content: { type: 'array', items: { type: 'string', enum: ['code', 'docs', 'config', 'all'] }, description: '要检索的内容类型（默认 code）' },
            snippetLines: { type: 'integer', minimum: 1, maximum: 40 },
          },
          required: [],
        },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          if (args?.relatedFile && Number.isFinite(Number(args?.relatedLine))) {
            const result = await translator.relatedCode(projectId, { file: args.relatedFile, line: Number(args.relatedLine), topK: args?.topK || 6 })
            return { text: JSON.stringify({ ...result, notice: '语义邻居与地图邻居都要读源码核实；语义相近不等于调用关系。' }) }
          }
          const result = await translator.searchCode(projectId, String(args?.query || ''), { topK: args?.topK, content: args?.content || null, snippetLines: args?.snippetLines })
          return { text: JSON.stringify({ ...result, notice: '语义检索候选（可能误中相似措辞），不是调用关系；请读命中片段与源码确认后再使用。' }) }
        },
      },
      {
        name: 'workspace_wiki_search_nodes',
        description: '在项目精确地图中只读搜索代码节点（函数、信号、事件处理、路由、文件）或区域地址树。传 query 搜符号节点；传 regionId 或 regionQuery 浏览从粗到细的区域层级与路线。不调用模型。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            projectId: { type: 'string', description: '已登记的项目 id（可省略）' },
            query: { type: 'string', description: '要查的名称、路径片段或行为词；多个词用空格分隔' },
            kind: { type: 'string', description: '可选：function / signal / handler / route / file / symbol' },
            regionId: { type: 'string', description: '可选：查看该区域下的子区域' },
            regionQuery: { type: 'string', description: '可选：按地名或路线名搜索区域树' },
            limit: { type: 'integer', minimum: 1, maximum: 50 },
          },
          required: [],
        },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          if (args?.regionId || args?.regionQuery) {
            const result = translator.region(projectId, { regionId: args?.regionId || '', query: args?.regionQuery || '', limit: args?.limit })
            return { text: JSON.stringify({ ...result, notice: '地址树与路线名由地图事实确定性生成，只读。' }) }
          }
          const nodes = await translator.searchNodes(projectId, String(args?.query || ''), { kind: args?.kind || null, limit: args?.limit })
          return { text: JSON.stringify({ projectId, notice: '静态导航节点；仍需读取真实源码核对。', nodes }) }
        },
      },
      {
        name: 'workspace_wiki_neighbors',
        description: '查看某个文件/函数/信号/路由的相邻代码节点（上游调用方、下游被调用、信号连接、引用等），可选附带其完整地址层级与命名路线。只读、不调用模型。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            projectId: { type: 'string', description: '已登记的项目 id（可省略）' },
            file: { type: 'string', description: '项目内文件路径；可配合 line 或 symbol' },
            line: { type: 'integer', minimum: 1, description: '可选：文件行号' },
            symbol: { type: 'string', description: '可选：函数/信号/事件名（与 file 同用）' },
            nodeId: { type: 'string', description: '可选：节点 id' },
            direction: { type: 'string', description: 'both（默认）/ upstream / downstream' },
            includeAddress: { type: 'boolean', description: '可选：同时返回从粗到细的区域地址路径与路线' },
            limit: { type: 'integer', minimum: 1, maximum: 60 },
          },
          required: [],
        },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const direction = ['upstream', 'downstream', 'both'].includes(args?.direction) ? args.direction : 'both'
          const result = await translator.neighbors(projectId, { file: args?.file, line: args?.line, symbol: args?.symbol, nodeId: args?.nodeId, direction, limit: args?.limit })
          if (args?.includeAddress) {
            try { result.address = translator.region(projectId, { nodeId: result.node?.id || args?.nodeId || '', file: args?.file || '', symbol: args?.symbol || '' }) } catch {}
          }
          return { text: JSON.stringify({ ...result, notice: '静态导航关系，可能包含同名或动态派发遗漏；修改前请读源码确认。' }) }
        },
      },
      {
        name: 'workspace_wiki_resources',
        description: '查看共享字段/资源（水闸）：哪些字段被多个函数/文件读写，或给出字段名查看它的全部读写者。只读、不调用模型；结果只是语法级引用，不是数据流证明。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id（可省略）' }, query: { type: 'string', description: '可选：按字段名过滤（不区分大小写）' }, field: { type: 'string', description: '可选：查看某一个字段的全部读写者' }, limit: { type: 'integer', minimum: 1, maximum: 60 } }, required: [] },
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
        description: '静态地图发现的契约缺口候选：Qt signal 未接 handler、HTTP 路由无调用方/调用未知路由、配置键只读不写、字段读写失衡等。默认只回 counts+sample；detail:true 返回完整清单。只读。',
        parameters: { type: 'object', additionalProperties: false, properties: { projectId: { type: 'string', description: '已登记的项目 id（可省略）' }, limit: { type: 'integer', minimum: 1, maximum: 40 }, detail: { type: 'boolean' } }, required: [] },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          const result = await translator.contractHints(projectId, { limit: args?.limit, detail: args?.detail === true })
          return { text: JSON.stringify({ ...result, notice: '这些是静态候选，不是已确认的 bug；请按 file:line 读源码核实。' }) }
        },
      },
      {
        name: 'workspace_wiki_verify_change',
        description: '改前影响评估与改后安全体检（合并 impact + 反馈闭环）：传 files 返回风险等级、上下游调用者、受影响测试、共享水闸与历史回归预警（pastRegressions）。也支持 action=record_feedback 记录本次改动结果（ok|regressed|unknown）或 action=list_feedback 查看历史反馈。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            projectId: { type: 'string' },
            action: { type: 'string', enum: ['verify', 'record_feedback', 'list_feedback'], description: '默认 verify' },
            files: { type: 'array', items: { type: 'string' }, description: '准备修改或已修改的项目内相对文件路径' },
            description: { type: 'string', description: '这次改了什么（一句话）' },
            verdict: { type: 'string', enum: ['ok', 'regressed', 'unknown'], description: 'action=record_feedback 时的结果判定' },
            note: { type: 'string', description: 'action=record_feedback 时的备注/避坑说明' },
            limit: { type: 'integer', minimum: 1, maximum: 80 },
          },
          required: [],
        },
        output: textOutput,
        async execute(args) {
          const ids = allIds(); if (!ids.length) throw new Error('还没有登记的项目')
          const projectId = pickProject(args)
          if (args?.action === 'record_feedback') {
            return { text: JSON.stringify(translator.recordChangeFeedback(projectId, { files: args?.files || [], description: args?.description || '', verdict: args?.verdict || 'unknown', note: args?.note || '' })) }
          }
          if (args?.action === 'list_feedback') {
            return { text: JSON.stringify(translator.changeFeedback(projectId, { limit: args?.limit })) }
          }
          const result = await translator.verifyChange(projectId, { files: args?.files || [], description: args?.description || '', limit: args?.limit || 40 })
          return { text: JSON.stringify({ ...result, notice: '风险与影响是地图推断；必须实际读源码、运行测试后再声称改好。' }) }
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
