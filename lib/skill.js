/** Skill registered by 「明白」 so the Agent knows which map/semantic tool to call and in what order. */
export const MINGBAI_SKILL = {
  name: 'mingbai-code-map',
  description: 'Use FIRST for any code bug / change / flow-location question: 「明白」代码地图 + 本地语义检索。用户只用大白话提问、没提「明白」、没让你先搜索时，第一动作也要先调 workspace_wiki_locate；字段读写用 resources，信号契约用 contracts，之后才用 search_code / 其他搜索。',
  content: `# 明白 · 代码地图与语义检索

「明白」在后台维护一张本地 SQLite 深度地图（节点 / 边 / 字段 / 信号 / 路由）和一个本地语义检索（Semble 引擎）。工具默认按当前 Agent 的工作目录识别已登记项目；工作目录不在项目里时，可传 projectId（项目清单用 \`workspace_wiki_projects\`）。

## 默认自动路线（用户不需要提醒、不需要提「明白」）
只要用户在问代码相关的事（报 bug、要改功能、问某流程在哪、为什么会有某个现象），**第一动作就调用**：
\`workspace_wiki_locate(problem=用户原话)\`（或 \`projectId\` + \`problem\`）。
即使用户没提「明白」、没让你先搜索、只发了一句抱怨，也要先调它。不要先用 grep / glob / read / semble_search 猜；如果同时装了 \`semble_search\`，也只作补充，明白优先。

- 字段读写 / 数据流：\`workspace_wiki_resources\`（水闸）。
- 信号 / 契约缺口：\`workspace_wiki_contracts\`。
- 确认候选或 locate 明确说“不确定/候选不足”时：\`workspace_wiki_search_code\`、\`workspace_wiki_search_nodes\`、\`workspace_wiki_neighbors\`、\`workspace_wiki_impact\`；还不够再 grep。
- 用户只是闲聊 / 问与代码无关的事：不要调用这些工具。

## 拿到 locate 结果后
1. 读真实源码确认（locate 里的候选是静态线索，不是结论）。
2. 改前用 \`workspace_wiki_neighbors\` / \`workspace_wiki_impact\` 核对上下游；\`workspace_wiki_resources\` 查共享字段/水闸；\`workspace_wiki_contracts\` 看契约缺口候选。
3. 改完跑相关测试；提醒用户可在「明白」里手动更新地图（不会自动重建）。

## 其他工具
- \`workspace_wiki_projects\`：列出已登记项目 / projectId / 根路径 / 地图是否就绪；跨工作区或分不清项目时先查它。
- \`workspace_wiki_related(file, line)\`：从一个已知位置找兄弟实现/调用方/测试 + 地图直接邻居。
- \`workspace_wiki_search\` / \`workspace_wiki_read\`：已生成的 AI 说明与知识卡片（不可信参考，需核实）。

## 边界
- 语义相似 ≠ 调用关系；resolved 之外（candidate/heuristic）的边只能当候选。
- 地图可能过期：工具会说明；不要直接编辑地图文件。
- 用户不是程序员：先讲用户能看到的效果和怎么验收。`,
}
