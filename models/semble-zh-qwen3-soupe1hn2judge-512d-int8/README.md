---
library_name: model2vec
license: mit
base_model: Qwen/Qwen3-Embedding-0.6B
model_name: semble-zh-qwen3-soupe1hn2judge-512d-int8
tags:
- embeddings
- static-embeddings
- sentence-transformers
- code-search
- chinese
---

# semble-zh-qwen3-soupe1hn2judge-512d-int8

A fast **static embedding model for Chinese-first code retrieval**, built for [Semble](https://github.com/MinishLab/semble)-style hybrid search. It is a single 512-dimensional int8 embedding table (31 MB) distilled from [Qwen3-Embedding-0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B) with [Model2Vec](https://github.com/MinishLab/model2vec) — no transformer layers, so embedding is just dictionary lookups: CPU-only, milliseconds per query, no GPU and no API key.

## Why this model exists

The default Semble embedder, [`minishlab/blink-code-16M-int8`](https://huggingface.co/minishlab/blink-code-16M-int8), is English-centric. When an agent (or a non-programmer) asks about code **in Chinese** — 「点新消息通知弹窗后，没有跳到对应会话并定位到那条消息」 — against a codebase with English identifiers, blink routinely misses the right files. This variant closes that gap while staying within measurement noise of blink on English queries.

## Training recipe

1. **Static distillation** (Model2Vec method): the Qwen3-Embedding-0.6B sentence encoder is collapsed into a static token embedding table with PCA to 512 dims, SIF weighting, last-token pooling, int8 quantization.
2. **Chinese-aware tokenizer corpus**: Chinese Wikipedia (zhwiki) + code with Chinese comments + CoIR code corpus, so the static table covers the Chinese vocabulary that actually appears in comments and queries.
3. **Supervised fine-tune on Chinese query pairs**:
   - synthetic Chinese question generation over real code chunks (two generator rounds),
   - Chinese-comment-mined pairs, CSN-Zh open data,
   - **LLM-judge relevance labels**: ~5k queries × 10 candidates scored 0–3 by a DeepSeek model (position-controlled), used as pair/triple supervision — the `judge` in the name.
4. **Model soup**: weight-averaging over fine-tune seeds (`soup` + `e1hn2` in the name) for stability.

## Results

All numbers below are **local, self-built evaluations — not official benchmarks**. Treat them as directional.

**A. Bilingual code-search set (110 queries, graded nDCG@10)** over three small/medium repositories (a Python notes app fixture and two TypeScript DSH plugins):

| Model | zh nDCG@10 | zh file-hit@5 | en nDCG@10 |
|---|---:|---:|---:|
| blink-code-16M-int8 | 0.124 | 0.445 | 0.490 |
| **this model** | **0.206 (+67%)** | **0.582** | 0.489 (−0.08 pp, parity) |

With the 明白 map-anchor reranker on Chinese queries: 0.251 (+103% over blink raw).

**B. Real production monorepo (10 golden questions, Chinese prompts)** — a desktop IM client for Kylin ARM64 Linux (Qt5/QML C++ client + Go server): raw file-hit@5 **0.30 → 0.50**; with rerank 0.60. In the live `workspace_wiki_locate` tool path, this model's top-1 hit the actual root-cause file where blink and the non-judge variant did not.

**C. Position-controlled blind judging** (two rounds, A/B order swapped): this model 4 wins / 3 losses / 3 ties vs the non-judge soup variant — the judge labels buy accuracy on navigation/signal questions without losing stability.

## Known limitations / evaluation scope

- **Evaluated on one production project only** (the Kylin-system Qt/Go IM client above) plus the 110-query set over three small repos. **Other domains — web frontends, Java/Rust/C# codebases, microservice trees, very large monorepos — have not been tested yet**; Chinese gains may vary, and generalization is unverified.
- The evaluation datasets are self-built and self-annotated (LLM-assisted); they are not published here and not comparable to CoIR or other official leaderboards. This model is **not** claimed to beat blink on official benchmarks.
- As a static (bag-of-tokens) embedder it inherits Model2Vec-class limits: no deep multi-token context modeling, so subtle whole-function semantics can still be missed — retrieval candidates should always be verified against source, which is exactly how the 明白 plugin uses it.
- Further evaluation on additional projects is planned; results will be added here as they are measured.

## Usage

**Bundled**: 明白 (Mingbai) ships this model and selects it automatically for Chinese queries; English queries fall back to blink. No setup needed.

**Standalone** (Python):

```python
from model2vec import StaticModel

model = StaticModel.from_pretrained("./semble-zh-qwen3-soupe1hn2judge-512d-int8")
embeddings = model.encode(["点新消息通知弹窗后没有跳到对应会话"])
```

Works with `model2vec`, `model2vec-rs`, or `sentence-transformers`. Also usable directly as a Semble embedding model via `SEMBLE_MODEL_NAME=/path/to/this/directory`.

## Acknowledgements & licensing

- Distillation method and retrieval stack: [MinishLab/model2vec](https://github.com/MinishLab/model2vec) and [MinishLab/semble](https://github.com/MinishLab/semble) (MIT).
- Base encoder: [Qwen3-Embedding-0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B) (Apache-2.0).
- Corpus: Chinese Wikipedia (CC-BY-SA, not redistributed), CoIR task corpora, CSN-Zh; query supervision generated locally.
- This model is released under **MIT**, following Model2Vec ecosystem practice for distilled static models.
