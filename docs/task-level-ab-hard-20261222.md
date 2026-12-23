# 12 题无提醒更难评测（自动接管固化后 · 2026-12-22）

数据：`docs/task-level-ab-hard-20261222.json` · 金标：`tests/eval/myim/hard.json` · 任务模型：`aliyun/qwen3.8-flash`（本轮会话模型，与上一轮 deepseek 不同，组内自洽）

## 设置

- **完全无提醒**：每个子代理全新独立会话，提示词只有「项目路径 + 用户大白话问题 + 只读护栏」，**没有任何**“先用代码搜索/定位工具”“先 locate”“用明白”之类的指令。
- 子代理工作目录是 `DSH插件`（不在 示例项目 项目内）→ 验证的正是本次固化的**全局 auto-route**（跨工作区按项目名/路径接管），比“在 示例项目 工作区里”更苛刻。
- 12 题 = 8 道现有金标（含多跳/字段/配置/契约）+ 4 道**新难题**（来自真实修复 commit：跨层 token 安全时序、QML↔C++ 信号契约、Go 事务顺序、异常路径原子写）。金标节点全部先经当前地图核实（nodeRecall 100%）。
- 反例控制 2 个（翻译、写请假条）：验证不会误触发。
- semble 对照：禁用明白重跑 4 道新题；因账号配额 429 限流只完成 1 题（如实标注）。

## 结果

### 1. 自动接管率：**12/12**

每一题的**第一个实质工具调用都是 `workspace_wiki_locate`**，且先于任何 grep/glob/read/bash/semble。用户不需要提「明白」、不需要教用工具、甚至不需要把对话工作区切进项目——只要问题里出现项目路径/名称，路由就生效（本会话的 systemPrompt 里也实测出现了【明白 · 自动使用规则｜全局】段，禁用插件后该段退役、恢复后重新注入）。

### 2. 准确性：Top3 命中 11/12，主因分 23/24，编造 0，需追问 0

| 题 | 类型 | Top3 | 主因 | 亮点 |
|---|---|---:|---:|---|
| notification-click-route | 多跳链路 | 1 | 2 | 顺带发现原生气泡无 messageClicked、“新会话 dead-entity 误杀”两个真缺口 |
| seq-field-shared | 字段枚举 | 1 | 2 | **命中上一轮双方都没覆盖的 `data`/`removeById`**（resources 水闸 + grep 结合） |
| go-run-init | 启动链 | 1 | 2 | 7 张缓存 map + 配置中心 + 懒加载回灌细节 |
| auth-changed-signal | 信号契约 | 1 | 2 | 11 处发出点全列；还纠正了 contracts 的一个误报候选 |
| announcement-detail-route | 前后端跨层 | 1 | 2 | 指出点开公告实际发两个请求 |
| login-success-qml | 事件链 | 1 | 2 | 3/3 期望节点；区分 restoreSession 不发 loginSuccess 的分支 |
| logout-context-call | 跨层调用 | 1 | 2 | 区分 logout vs forceLogout |
| worker-jobs-config | 配置键 | 0 | 1 | 答成服务端 `ws.dispatch_shards`（服务端视角是正解+发现配置漂移），未命中金标 `MYIM_WORKER_JOBS`（测试工装变量）——**题面歧义，金标待修订** |
| server-switch-old-token（新） | 安全时序 | 1 | 2 | 4/4 期望节点；额外发现手改 server.json 绕过闸门、serverUrl 可写属性两个真缺口 |
| older-history-load-failed（新） | 信号契约 | 1 | 2 | 4/4 期望节点；追到修复 commit 与守卫测试 |
| quit-group-system-message-order（新） | 事务顺序 | 1 | 2 | 讲清“先业务后通知”与 HandleSystemEvent 内部通道设计动机 |
| download-atomic-save（新） | 异常路径 | 1 | 2 | 2/2 期望节点；点出 `setDirectWriteFallback(false)` 这个最易漏的坑 |

### 3. 成本

- 12 题合计：188 次工具调用、17.54M tokens、1758s → **平均 1.46M tokens / 147s / 15.7 工具每题**。
- 4 道新难题平均比旧题更省（h12 仅 5 工具 / 0.60M / 56s；h7 7 工具 / 0.57M）。
- semble 对照（唯一完成的 quit-group 题）：14 工具 / 1.01M / 86s，答对——该题 semble+git 历史也能做（答案在 commit message 里）；其余 3 题因 429 缺测。上一轮 3 题对照（deepseek 模型）显示明白组准确率打平、token −48.5%。

### 4. 反例控制

- 翻译题：**0 次**明白工具调用，明确按规则跳过。
- 写请假条：误触 2 次 `search_nodes`（因题面带“这个项目：”前缀诱导），空结果后放弃、答案未受影响。→ 边界基本成立，n2 这类“项目前缀+非代码请求”仍有轻微误触。

## 结论

1. **“装上 → 首次建图 → 以后对话自动走”已固化**：跨工作区 12/12 无提醒自动 locate 首调；个人说明书仍只在项目目录内注入（隐私不泄露）；禁用插件即全部退役。
2. 更难关卡上质量站得住：11/12 Top3、23/24 主因分、0 编造；4 道新难题（安全时序/信号契约/事务顺序/异常路径）全部命中期望节点，还多次发现金标之外的真实缺口。
3. 待办：`worker-jobs-config` 题面修订（歧义）；n2 型误触可在 auto-route 文案里再收紧（“与代码无关的请求即使提到项目名也不要调用，先反问”）；semble 对照 3 题因配额缺测，配额恢复后可补。
