# 12 题 × 2 组重跑（4 并发上限，deepseek-v4.1-flash-1214 · 2026-12-22）

数据：`docs/task-level-ab-hard-deepseek-20261222.json` · 金标：`tests/eval/myim/hard.json` · 模型：`aliyun/deepseek-v4.1-flash-1214`（父路由继承）

## 设置

- 12 道 hard 题（4 新难题来自真实修复 commit + 8 道现有金标题）；**两组都跑全 12 题**。
- 每组 3 批 × 4 个并行子会话；**每批 4 个全部结束后才开下一批**，全程**最大并发 4**。24/24 成功，无 429、无重试。
- 提示词只有「项目路径 + 用户大白话问题 +（只读排查，不要修改任何文件）」；**不含**任何工具名、搜索建议、明白字样。
- 两个「组」：
  - **明白组**：workspace-wiki 启用、dsh-semble 启用（当前实际状态）。12/12 会话的 system/message 实测带【明白 · 自动使用规则｜全局】（子代理 cwd 在 `DSH插件`，跨工作区生效）。
  - **semble 组**：**禁用 workspace-wiki**，dsh-semble 启用（对照组）。
- 建图仍为手动：本轮未添加、也未修改任何「自动建图/添加项目后自动分析」逻辑；`mapJobs.start` 仍只由 `/map/action start`（用户点击「开始建立地图」）触发。

## 结果

| 题 | 明白 tokens / 工具 / 耗时 | semble tokens / 工具 / 耗时 | Top3 / 主因（两组相同） |
|---|---:|---:|---:|
| 01 server-switch-old-token | 2.00M / 42 / 109s | 2.65M / 37 / 99s | 1 / 2 |
| 02 older-history-load-failed | 1.64M / 21 / 57s | 1.75M / 21 / 56s | 1 / 2 |
| 03 quit-group-system-message-order | 0.71M / 12 / 28s | 1.75M / 24 / 70s | 1 / 2 |
| 04 download-atomic-save | 1.58M / 22 / 178s | 1.25M / 18 / 45s | 1 / 2 |
| 05 notification-click-route | 2.73M / 21 / 121s | 5.06M / 37 / 172s | 1 / 2 |
| 06 seq-field-shared | 5.06M / 38 / 151s | 4.51M / 72 / 165s | 1 / 2 |
| 07 go-run-init | 1.79M / 32 / 70s | 5.73M / 50 / 199s | 1 / 2 |
| 08 auth-changed-signal | 0.77M / 14 / 44s | 1.09M / 21 / 43s | 1 / 2 |
| 09 announcement-detail-route | 0.83M / 14 / 26s | 0.99M / 13 / 28s | 1 / 2 |
| 10 login-success-qml | 1.57M / 23 / 64s | 3.40M / 44 / 111s | 1 / 2 |
| 11 logout-context-call | 0.57M / 7 / 22s | 0.97M / 13 / 23s | 1 / 2 |
| 12 worker-jobs-config | 11.29M / 73 / 396s | 3.76M / 48 / 141s | 0 / 1（金标题面歧义） |

**汇总**

| 指标 | 明白（自动） | semble 对照 | 差异 |
|---|---:|---:|---:|
| Top3 命中 | 11/12 | 11/12 | 平 |
| 主因分（满分 24） | 23 | 23 | 平 |
| 编造 / 需追问 | 0 / 0 | 0 / 0 | 平 |
| 工具调用总数 | 319 | 398 | **−19.8%** |
| 总 tokens | 30,569,070 | 32,919,880 | **−7.1%** |
| input / output tokens | 781,518 / 110,944 | 855,605 / 133,651 | −8.7% / −17.0% |
| 中位 tokens / 题 | 1.61M | 2.20M | −26.7% |
| 中位工具 / 题 | 21.5 | 30.5 | −29.5% |
| 总耗时（12 题相加） | 1265s | 1151s | +9.9% |
| 中位耗时 / 题 | 66.8s | 84.7s | −21.1% |

**逐题成本**：明白在 **9/12** 题 token 更少；semble 只在 04（1.25M vs 1.58M）、06（4.51M vs 5.06M）、12（3.76M vs 11.29M）更省。扣除 12 题的离群值后：**明白 19.28M vs semble 29.16M（−33.9%）**。总耗时被 04/12 两题拉高（明白 178s/396s），中位数才更能代表常态。

## 自动接管（本轮同样实测）

- **明白组 12/12**：首个实质工具全是 `workspace_wiki_locate`，先于任何 grep/bash/read；12/12 会话 system/message 都确认带 auto-route 段。
- **semble 组**：12 个会话首个工具全是 bash（没有任何一个自动调 `semble_search`）；整轮只有 1 个会话用过 1 次 `semble_search`，**11/12 会话完全没碰它的 MCP 工具**、也都没加载其技能。→ dsh-semble 的「Use FIRST」skill 并不会被模型自动执行，这正是要固化成系统规则的原因。
- 无提醒文案（无「先搜索/用工具/明白」）；子代理 cwd 不在 示例项目 项目内，靠全局自动路由命中。

## 质量说明

- 除 12 题外，双方都高质量完成：4 道新难题都抓到核心（切服安全时序 `serverAddressApplied → wsClient->disconnect → forceLogout`；历史失败与到尾共用 `olderLoaded(0)`；退群先写通知后业务的时序；`QSaveFile` 原子提交 + `setDirectWriteFallback(false)` + Content-Length 对账）。
- **06 seq**：S 点名了 `removeById`；M 没写函数名但引到 `message_model.cpp:28`（data 函数内的 SeqRole）与 `:239`（removeById 内清 `m_seqSet`），按位置都命中。若**严格按符号名**统计：M 10/12、S 11/12（仍仅差一格）。
- **12 worker-jobs-config**：双方都答「服务端 `ws.dispatch_shards` 只登记没接线，真实并发是 hub.go 常量 16」；都没提金标期望的 `MYIM_WORKER_JOBS`（测试工装的构建并行环境变量），主因各计 1、Top3 不计。题面需改（如明确「构建/测试工装里」）后再计分。

## 结论：semble 删不删？

- **准确性打平（11/12、23/24，0 编造），明白在成本上小幅占优**：总 tokens −7.1%、工具 −19.8%、中位 token −26.7%、中位耗时 −21.1%；总耗时反而 +9.9%，被两个离群题拖累。而且 dsh-semble 的 MCP 工具在这 12 题里**只有 1 次被用到**（11 题完全没用），自动首调更做不到。
- **建议：可以卸载/停用 dsh-semble，只保留明白。** 这不会损失准确率，还省 token/工具调用，也消除两个 skill 在首调时的竞争；但优势不算压倒性（总 tokens 只差 7%，总耗时没赢），所以如果只是图有个 fallback，留着也不碍事——**不删也没风险**。本次没有替你卸载，两个插件当前都处于启用状态。
