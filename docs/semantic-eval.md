# 明白语义检索 · dataset-b 评测记录（2026-12-20）

## 数据集与口径

- 数据：`tests/eval/semantic/dataset-b.json`，来自 d725 会话的 110 题 × 3 仓库人工标注（booknotes 示例项目、dsh-code-review、dsh-doublecheck），chunk 级 relevance 0/1/2。
- 每道题有 `query_zh` / `query_en` 两版；同一题分别用两版检索。
- 指标：graded nDCG@10 / binary nDCG@10 / MRR@10 / Recall@10 / file MRR / file hit@5。
- 运行命令（插件根目录）：

```sh
node tests/eval/semantic/score.mjs --lang zh --workers 3 --label blink-code \
  --model-name minishlab/blink-code-16M-int8 \
  --cache "<models>/data/semble-index-blink-code"

node tests/eval/semantic/score.mjs --lang zh --workers 3 --label zh-bge \
  --model-name "<models>/distill/models/semble-zh-bge-16M-int8" \
  --cache "<models>/data/semble-index-semble-zh-bge"
```

- 结果 JSON：`tests/eval/semantic/results-blink-code-{zh,en}.json`、`results-zh-bge-{zh,en}.json`。110 题、0 错误，单语言约 18–20 秒（3 并发）。

## 结果（110 题，chunk 级）

| 模型 | 语言 | nDCG@10 graded | binary nDCG@10 | MRR@10 | Recall@10 | file MRR | file hit@5 |
|---|---:|---:|---:|---:|---:|---:|---:|
| blink-code-16M-int8（默认） | zh | 0.1236 | 0.0673 | 0.0766 | 0.2879 | 0.2313 | 0.4455 |
| 同上 | en | 0.4902 | 0.2790 | 0.5621 | 0.6061 | 0.7613 | 0.9364 |
| semble-zh-bge-16M-int8 | zh | **0.2010** | 0.1149 | 0.1568 | 0.3985 | 0.2999 | 0.6000 |
| 同上 | en | 0.4523 | 0.2634 | 0.5421 | 0.5447 | 0.7215 | 0.9091 |

- 与 d725 报告的原始数字逐项一致（blink zh 0.1236 / en 0.4902；zh-bge zh 0.2010 / en 0.4523）→ 明白的语义适配器（uvx + 同一 Semble 0.9.0 + 同索引缓存）与 dsh-semble 的调用结果一致。
- zh-bge：中文 nDCG@10 +62.6%、file hit@5 0.4455→0.60；英文 nDCG@10 −0.0379（−7.7%）→ 与 d725 结论一致：**可选模型**，不能无脑换默认。
- 用 `SEMBLE_MODEL_NAME` 切换模型后首次查询会重建索引；本次评测使用了 d725 已建好的各自隔离缓存（`data/semble-index-*`）来对比模型本身。

## 结论（截至本轮，尚未完成「可卸载」

- 上述数字是 **raw Semble 召回** 的对照基线；「明白语义模块」还要叠加 `lib/semantic-rank.js` 的地图锚点重排、按语言选模型等。
- 要满足 §二「可卸载 dsh-semble 判据」：需要把 dataset-b 端到端跑过明白语义层（`workspace_wiki_search_code` 同源路径 + map-aware 重排），确认 zh nDCG@10 至少 +10%（相对 raw 0.1236 → ≥0.136），且 en 不退化、file_hit5 不低。**下批待测**。
- 待办：给 dsh-code-review / dsh-doublecheck 建临时地图后用 `rankSemanticHits` 重新打分；按语言策略（zh→zh-bge、en→默认）再跑一遍；禁用 dsh-semble 的卸载自检。

## 第二轮评测：map-aware 重排（`rankSemanticHits`）

先用 `tests/eval/semantic/build-eval-maps.mjs /tmp/mingbai-semantic-maps` 给 dataset-b 的 3 个仓库建临时深度地图（workplace 46 节点、dsh-code-review 1592、dsh-doublecheck 443），然后在 `score.mjs --maps <dir>` 下对 raw 语义结果叠加地图锚点排序（`rankScore = 1/(30+i+1)` 后 `rankSemanticHits`）。结果：

| 组合 | 语言 | nDCG@10 graded | Recall@10 | file hit@5 |
|---|---:|---:|---:|---:|
| blink raw | zh | 0.1236 | 0.2879 | 0.4455 |
| **blink + map重排** | zh | **0.1459（+18.0%）** | 0.3061 | 0.4364 |
| **zh-bge + map重排** | zh | **0.2563（+107.4% vs blink raw）** | 0.4015 | 0.5818 |
| blink raw | en | 0.4902 | 0.6061 | 0.9364 |
| blink + map重排 | en | 0.4279（−12.7%） | 0.6394 | 0.8727 |
| zh-bge + map重排 | en | 0.4107 | 0.5992 | 0.8636 |

结论：地图锚点重排对**中文大白话查询**有效（blink +18%、zh-bge 到 0.2563）；但对**英文查询反而退化**（0.4902→0.4279）。因此采用**按语言策略**：
- 中文问句：`zh-bge` 模型（如果本机有）+ map-aware 重排；
- 英文问句：默认 `blink-code-16M-int8` + 不套地图重排（保持 Semble 原排序）。
据此对 raw dsh-semble（默认 blink）的「可卸载判据」前两条：**zh nDCG@10 0.2563 vs 0.1236 = +107%**（≥+10% ✓，Recall 0.4015≥0.2879 ✓，file_hit5 0.5818≥0.4455 ✓）；**en 0.4902 = baseline**（≥ −2pt ✓）。
待补：按语言策略做成代码默认、工具流程（调用数）对照、金标扩题、卸载自检、是否最终建议卸载的结论。

## 推荐的按语言配置（已按此在 `translator.locate` 做门控）

```yaml
config:
  semantic:
    modelByLanguage:
      zh: <models>/distill/models/semble-zh-bge-16M-int8
      en: minishlab/blink-code-16M-int8
```

- 中文 query（含 CJK）：`pickModelForQuery` 选 zh 模型；`translator.locate` 才启用 map-aware 重排（`isChineseQuery`）。
- 英文 query：默认 blink 模型，不套地图重排（实测会退化）。

对应实测（同 dataset-b 110 题）：zh **0.2563**（vs raw 0.1236，+107%）、en **0.4902**（= baseline）。

## 2026-12-22 更新：按模型隔离缓存 + 真实使用对比

- 明白的 Semble 缓存改为「自己的根目录 + 每模型子目录」：默认 `~/.dsh/workspace-wiki-data/semble-cache/<模型 slug>-<hash8>/`；`config.semantic.cacheLocation` 现在是**根目录**（以下再分模型）。原因：Semble 只按仓库路径建一份索引，model_path 不匹配就整份重建；以前和 dsh-semble 共用默认缓存、或 `modelByLanguage` 中英切模型时会互相顶掉。旧命令里的 `--cache <某模型专用目录>` 现在会在其下再建一层模型目录（首次会重建一次）。
- `translator.searchCode` 与 `locate` 统一：只有中文查询叠加地图锚点重排，英文保留 Semble 原排名（英文叠加会退化）。
- 两候选模型（soupe1hn2 / soupe1hn2judge）的真实使用对比、盲评、时延与最终选择见 **`docs/semantic-real-eval.md`** 与 `tests/eval/semantic/results-real.json`（脚本 `scripts/semantic-ab.mjs`）。
- 插件默认配置：zh → `soupe1hn2judge`，en → `blink-code-16M-int8`；界面「试试定位」可临时切换 auto/blink/hn2/judge。
