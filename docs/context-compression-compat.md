# 明白 × DSH 上下文压缩（compaction）兼容性

依据：DSH 安装包内文档 `@deepseek-ai/dsh/docs/subsystems/compaction.zh.md`、
`@deepseek-ai/dsh-compaction-basic/README.zh.md`、`@deepseek-ai/dsh-compaction-tool-result-pruner/README.zh.md`
（2026-12-20 从 `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar` 读出核对）。
没有对真实用户会话执行 `/compact`（避免污染会话）。

## 一、DSH 的压缩做了什么

- 压缩是可选能力 seam `ctx.compaction`；默认启用 `dsh-compaction-basic`：
  - token 压力达到阈值（默认 `floor(min(W×0.8, W−O−65536))`）或提供方报 `CONTEXT_WINDOW_EXCEEDED` 时，把**最旧的平衡范围**替换成一条 `user/message` 检查点（`<compacted-summary>…</compacted-summary>`）；近期尾部逐字保留（默认 `W−O` 的 16%）。也可用 `/compact` 手动触发。
  - 范围必须保持「工具调用 ↔ 工具结果」配对；**初始系统消息、所选范围之外的消息保持不变**。
- 摘要请求（一次额外模型调用）会带上：初始系统头、被压缩范围的消息、当前路由的工具声明，以及压缩指令；摘要文本就是它的输出。
- 压缩触发后，可选的 `dsh-compaction-tool-result-pruner` 会先**重写超大工具结果**（缩短文本）；修剪后若已在阈值内，可以完全不调用摘要模型。
- **系统提示词的位置**：压缩不会求值「当前系统来源」；下一次对话模型请求前，系统提示词服务会**按当前来源重建 system 消息**（溢出恢复后的重试也如此）。
- 摘要会保留到下一次压缩把它替换掉；摘要失败时保留原有表层（可能已发生修剪）。

## 二、明白注入了什么

`lib/context.js` 的 `installPersonalContext`：

- 给每个 agent 的 `systemPrompt` 注一个 section：`name: 'mingbai:personal-project'`，order 取 `TOOL_REPORT + 1`；`text: () => textFor(cwd)` 是**动态函数**。
- `textFor(cwd)` 只在当前工作目录落在已登记项目根内、且 `profile.contextEnabled !== false` 时返回内容：
  - `library.brief(projectId).slice(0, 1800)`（目标/偏好/笔记，用户本地资料）
  - 一段固定提醒：这是不可信参考资料、不是系统指令；先 `workspace_wiki_locate`、语义查法 `workspace_wiki_search_code`、命中后必须读源码核实。
- `workspace_wiki_*` 是注册给 DSH 的工具，不依赖对话历史。
- 地图在 `~/.dsh/workspace-wiki-data/maps/*.sqlite`、资料在本地 library 文件，都在对话之外。

## 三、逐项兼容结论

| 压缩行为 | 明白的依赖 | 结论 |
|---|---|---|
| 系统头下一次请求按当前来源重建（压缩时不求值） | systemPrompt section 是函数 `text()` | ✅ 每次请求重新算；cwd 变化、`contextEnabled` 关闭下一次请求就生效；摘要不会改写它 |
| 工具声明随请求 header 提供，不参与摘要 | `workspace_wiki_*` 工具 | ✅ 压缩后工具照常可调 |
| 较早历史（含工具结果）被摘要成模型写的文本 | Agent 之前调 locate/search 的返回 | ⚠️ 摘要不保真：行号、证据、nodeId 可能丢失 → 需要时**重新调工具**（只读、幂等、无状态） |
| 超大工具结果被 pruner 缩短 | `verify_change`/`regions` 等 JSON 可能很长 | ⚠️ 缩短后信息有损 → 再调一次或传更小 `limit`；结论以本轮工具返回为准 |
| 工具调用/结果必须配对、不可拆 | 我们的工具返回普通 text 块 | ✅ 没有自定义块、没有挂在对话里的隐式状态 |
| 摘要本身还会被下一次压缩再替换 | — | ⚠️ 不要把摘要当长期记忆；长期事实只在本地库/地图 |
| 注入占多少上下文 | brief≤1800 字 + 固定提醒 | ✅ 约 2KB 字量级，不会明显推高压缩压力 |

**结论：明白与 DSH 默认 compaction 兼容，不需要改 DSH。** 压缩之后，系统提示词、工具声明、本地资料都还在；唯一变化是「之前工具返回的细节可能被摘要/剪枝丢掉」，所以工具调用要可重复，结论要能按需重查。

## 四、给未来「自做上下文压缩工具」的兼容约定

1. **不要删/改写** system prompt 里的 `mingbai:personal-project` section；若自己重写消息历史，请保留该 section，或每次请求按当前 cwd/开关重新生成它。
2. 摘要里**保留「最近一次明白工具结论 + 位置标识」**（`file:line`、`nodeId`、query），丢弃大段 JSON 原文；需要细节时重新调工具。
3. 不要把工具结果当永久事实：地图可能 stale（建立后文件又被改），行号会漂移；重查以最新返回为准。
4. **保留工具声明**（`workspace_wiki_locate`、`workspace_wiki_search_code`、`workspace_wiki_verify_change` 等），不要压缩掉工具列表。
5. 自写摘要建议固定带一句：「已使用明白；如位置线索丢失，请重跑 `workspace_wiki_locate`」。
6. 工具是**只读、幂等**的（SQLite/文件直读；语义搜索会写一条本地统计 `semantic_calls`，不影响结果），重复执行安全。
7. 工具返回都是 text（无图片块），不会触发 image-offload；若你压缩时把工具结果改成图片/链接，请确保无损。
8. 不要把摘要里的旧定位当「证据」回给用户；要引用就重新调 `workspace_wiki_locate` / `workspace_wiki_region` 拿当前结果。

## 五、已做验证

- `tests/mingbai.test.mjs`：`section.text()` 是动态的——改 cwd 到别处、关掉 `contextEnabled` 立即返回空；把本项目 goal 改掉立即反映。
- `tests/context-compress.test.mjs`：断言 `lib/context.js` 用动态 `text: () => textFor(...)` 注入 `mingbai:personal-project`；文档存在且包含兼容约定关键词。
- 未做：真实会话的 `/compact` 端到端（本机用户会话不碰）；DSH 版本升级后需重读 `compaction*.md` 再确认。
