# 语义模型「真实使用」对比：soupe1hn2 vs soupe1hn2judge vs dsh-semble（blink）

日期：2026-12-22 · 脚本：`scripts/semantic-ab.mjs` · 原始结果：`tests/eval/semantic/results-real.json`

## 结论（先看这里）

1. **数据上不分伯仲，但实际用法里 `soupe1hn2judge` 略胜**：dataset-b 110 题中文 nDCG 几乎持平（0.2059 vs 0.2046 raw；加地图锚点重排后 0.2512 vs 0.2492），盲评两轮（正序/反序）结果一致——judge 胜 4 题、hn2 胜 3 题、平 3 题。真正的差距出现在 **locate 实际工具路径**：同一问题 `点新消息通知弹窗后，没有跳到对应会话并定位到那条消息`，judge 的 top1 直接命中根因候选 `notification_center.cpp:195-204`（注释明确 convId=-1 导致不跳转），hn2 的 top1 是 `MessageListView.qml` 的滚动逻辑且自评“仍有较大不确定性”。
2. **两者都明显优于 dsh-semble 默认的 blink-code（中文）**：dataset-b 中文 nDCG 0.1236 → 0.2059（+67% raw；叠加地图重排 0.2512 = +103%）；示例项目 金标 10 题 raw fileHit5 0.30 → 0.50，map 重排后 0.60。英文基本持平（blink 0.4902；hn2 0.4856 差 −0.46 个百分点；judge 0.4894 差 −0.08 个百分点，都在 ≤2 点容忍内）。
3. **已落地**：**全部语言统一使用 `soupe1hn2judge` 单一模型**（英文 0.4894 vs blink 0.4902，只差 0.08 个百分点，无实质差距；不再按语言分流，`semantic.modelName` 直接指 judge）；界面「试试定位」的“语义模型”下拉仍可在 auto / blink / hn2 / judge 间临时切换（`~/.dsh/workspace-wiki-data/semantic-settings.json`），方便你亲手试。
4. **任务级完整会话 A/B 已补做（2026-12-22）**：第一轮子代理会话（明白组系统提醒未注入，cwd=DSH插件）semble 略胜（Top3 2/3 vs 1/3，主因分 5 vs 3，总 token 10.55M vs 10.59M）；随后在**真实 示例项目 工作区**重跑明白组 3 题（日志确认注入【明白·代码地图】提醒）——准确率追平（Top3 2/3、主因分 5/6），总 token **5.44M（−48.5%）**、工具 **108（−20%）**、耗时 **445s（−34.6%）**、需追问 0（基线 1）。**真实工作区下明白（judge）胜出，可以考虑卸载 dsh-semble**。详见 `docs/task-level-ab-20261222.md`、`docs/task-level-ab-20261222-real.md` 与两个 JSON。

## 方法

- 模型：`minishlab/blink-code-16M-int8`（dsh-semble 默认 / 对照）、`semble-zh-qwen3-soupe1hn2-512d-int8`、`semble-zh-qwen3-soupe1hn2judge-512d-int8`。
- **A. dataset-b 110 题**（3 个仓库、已有 chunk 级标注，zh/en 各跑）：`raw` = 仅 Semble 排序；`map` = `rankSemanticHits` 地图锚点重排（中文才启用，与最新 `searchCode` 一致）。指标沿用 `tests/eval/semantic/score.mjs`（graded nDCG@10 / Recall@10 / file hit@5）。
- **B. 示例项目 金标 10 题**（真实大仓库、真实中文问法）：用 `golden.json` 的 expectedNodes（file+symbol）算 fileHit@k 与 nodeHit@k（命中块与期望节点行区间重叠）、nodeMRR。
- **C. 盲评**：对 示例项目 10 题 top-5（含 6 行代码片段）做 A/B 盲评，随机标 A/B；随后把顺序完全对换再做第二轮，检验稳定性（两次由独立裁判子代理只读评分，未告知模型身份）。
- **D. 真实工具路径**：把运行时语义模型切到每个候选，调用真正的 `workspace_wiki_search_code` 与 `workspace_wiki_locate`（同一问题），观察候选、重排状态与模型。
- **缓存隔离**：每个模型独立缓存目录（`~/.dsh/workspace-wiki-data/semble-cache/<slug>-<hash>/`），不再与 dsh-semble 共用默认缓存，避免切模型导致整份索引被作废重建。

## 结果 A：dataset-b 110 题

| 模型 | 语言 | raw nDCG@10 | raw Recall@10 | raw fileHit@5 | map nDCG@10 | map Recall@10 | map fileHit@5 |
|---|---|---:|---:|---:|---:|---:|---:|
| blink-code（semble 默认） | zh | 0.1236 | 0.2879 | 0.4455 | 0.1459 | 0.3061 | 0.4364 |
| soupe1hn2 | zh | 0.2046 | 0.4106 | 0.5909 | 0.2492 | 0.4076 | 0.6091 |
| **soupe1hn2judge** | zh | **0.2059** | **0.4136** | 0.5818 | **0.2512** | **0.4136** | **0.6091** |
| blink-code | en | 0.4902 | 0.6061 | 0.9364 | —（英文不做地图重排） | | |
| soupe1hn2 | en | 0.4856 | 0.6030 | 0.9273 | — | | |
| soupe1hn2judge | en | 0.4894 | 0.6061 | 0.9273 | — | | |

（数据集为 B 集；与 d725 的 B 集数字量级一致，微小差异来自本脚本 topK=20 与 caches 重建后的浮点/索引细节。）

## 结果 B：示例项目 金标 10 题（真实大仓库）

| 模型 | fileHit@1 raw→map | fileHit@3 raw→map | fileHit@5 raw→map | nodeHit@5 raw→map | nodeHit@10 | nodeMRR raw→map |
|---|---|---|---|---|---|---:|
| blink-code | 0 → 0 | 0.1 → 0.4 | 0.3 → 0.5 | 0 → 0.1 | 0.1 | 0.0111 → 0.025 |
| soupe1hn2 | 0.1 → 0.2 | 0.3 → 0.6 | 0.5 → 0.6 | 0.1 → 0.2 | 0.2 | 0.11 → **0.15** |
| **soupe1hn2judge** | 0.1 → **0.3** | 0.3 → 0.6 | 0.5 → 0.6 | 0.1 → 0.2 | 0.2 | 0.11 → 0.1333 |

解读：中文候选模型在“真实大仓库的文件的命中”上比 blink 好（raw fileHit5 0.50 vs 0.30）；地图重排对中文有帮助（+0.1 fileHit5），但在**节点级**召回仍然偏低（top-10 才 ~0.2）——语义检索只负责“带来候选”，最终靠 locate 的扩展查询、地图路线、模型重排和源码核实。两候选在 node 层面互相持平（hn2 的 nodeMRR 略高，judge 的 fileHit1 略高）。

## 结果 C：盲评（两轮、A/B 互换）

- 第一轮随机标：hn2 胜 3（notification-click-route、go-run-init、notification-route-target），judge 胜 4（login-success-qml、logout-context-call、announcement-detail-route、seq-field-shared），平 3。
- 第二轮全部对换：**逐题结论完全相同**（judge 4 / hn2 3 / 平 3）→ 非位置偏差，结果稳定。
- 裁判理由摘要：judge 常把 `App.qml:689-707` 的登录成功、`AnnouncementStore::openDetail` 首项、`message_model.cpp` 的 seq 合并排前；hn2 在 notification 相关题的首项/第五项略好。

## 结果 D：真实 locate 工具对比（同一问题）

问题：`点新消息通知弹窗后，没有跳到对应会话并定位到那条消息`（示例项目 真实问题，金标 expectedNodes 为 App.qml on:activated/navigate、MainWindow openConversationAtSeq、ChatView jumpToAtMeSeq）。

| | soupe1hn2judge | soupe1hn2 |
|---|---|---|
| `workspace_wiki_search_code` top1 | MessageListView.qml:329-341 | MessageListView.qml:329-341（相同） |
| `workspace_wiki_locate` top1 | **`client-qt/src/domain/notification_center.cpp:195-204`**（high：弹窗分支 convId=-1，注释明说 App.qml 不 navigate） | `MessageListView.qml:329-341`（medium：滚动/跟随逻辑） |
| locate 其余主要候选 | NotificationPopup.qml:49-76、App.qml:262-279、notification_center.h:41-59 | notification_center.h:41-49、ChatView.qml:1101-1118（草稿保存）、gmut 脚本 |
| 模型重排 | 已生效（H1 修复后） | 已生效 |
| 结论 | 一条链指向根因，证据强 | 自评“仍有较大不确定性”，偏到滚动/草稿 |

注：仅 1 个问题、LLM 重排含非确定性，但方向与 dataset-b/示例项目/盲评一致。另：soupe1hn2 的 `locate` top1 是 MessageListView；`search_code` raw top5 两者几乎一样（共享相同候选），差别主要在 **locate 的候选集合 + 模型重排**，说明“模型 + 地图重排 + 重排”的组合才拉开差距。

## 时延与成本

- dataset-b：三模型中位 460–480ms/次（热），p90 ≤543ms；索引可忽略（小仓库）。
- 示例项目：热查询中位 blink 1.16s、hn2 1.05s、judge 1.09s；冷启动（首次建索引）blink 10.3s、hn2 13.0s、judge 15.4s（每个模型一份，之后复用）。
- 缓存占用（4 个仓库合计）：blink 367 MB、hn2 479 MB、judge 479 MB（按模型隔离后各有一份，首次切模型会重建一次索引）。如需省磁盘，可只保留 zh 需要的 judge 缓存与 en 的 blink 缓存。

## 最终配置

```yaml
semantic:
  modelName: <models>/distill/models/semble-zh-qwen3-soupe1hn2judge-512d-int8
  candidates: [blink-code, soupe1hn2, soupe1hn2judge]   # 供界面「语义模型」下拉试验
```

说明：`modelByLanguage` 已移除（过去是 zh→judge、en→blink）。英文上 judge 与 blink 基本持平（差 0.08 个百分点，远小于 2 点容忍），因此选择只用一个模型，避免中英切换时两份索引与两份缓存。

## 限制（诚实标注）

- 任务级完整 A/B 于 2026-12-22 两轮：子代理轮 semble 略胜，真实 示例项目 工作区修复提醒后明白胜（准确率平、成本 −20%~−49%）；样本小（3 题×1 次，Q3 双方都未覆盖期望函数），基线仍是子代理会话。检索层 + 双序盲评 + 1 个真实 locate 对比仍有效。
- 盲评由 LLM 裁判（同一默认模型），非人工标注；最终仍需你在真实任务里体感确认。
- dataset-b 是既有 B 集；d725 报告里 judge 在 C 集中文的显著提升在本脚本中未复测（脚本只带了 B 集）。
- 未卸载 dsh-semble。
- 最终采用单模型 `soupe1hn2judge`（用户决定：英文与 semble 差距不大就只用一个）；若之后想回退英文 blink，只需设置 `semantic.modelByLanguage.en: minishlab/blink-code-16M-int8`。
