# 明白 (Mingbai) · Your Project Manual & Coding-Agent Memory

> A DeepSeek Harness plugin: builds a local code map for every project, writes a manual you can actually read, and makes the DSH coding agent **automatically** consult it first — no need to mention "Mingbai" or any tool name.

Everything runs on your machine: static analysis, code maps and semantic indexes live in the plugin's own data directory (`~/.dsh/workspace-wiki-data/`). No source code is uploaded, and your project is never written to (single exception: see "Write boundaries").

[中文文档](README.md)

## What it solves

When a regular user (no programming background needed) hits "why doesn't this work / I want it to behave differently", they just say so in plain language to the DSH agent:

1. **Automatic localization**: the agent's very first action is a code-map lookup (`workspace_wiki_locate`), returning candidates backed by `file:line` evidence, upstream/downstream call chains and an acceptance checklist — instead of blind grepping.
2. **A manual you can read**: one click generates 4 non-programmer documents (project overview / usage guide / change impact / cautions) plus atomic knowledge cards — every claim cites source, editable, restorable, and manual edits survive incremental updates.
3. **Cross-session memory**: your goals, terminology and notes are injected into every DSH session for that project — no re-explaining context.

## Core capabilities

- **Deep code map** (built only when you click "Start building" — opening the page never auto-runs it)
  - Tree-sitter multi-language: TS/JS, Python, Go, Java, Rust, C/C++, C#, Dart, Vue + a dedicated QML adapter
  - Call binding: unique same-file/same-package declarations; Go cross-package calls resolved via `go.mod` module paths + import aliases; Qt `Q_OBJECT` signals / `Q_PROPERTY` / `Q_INVOKABLE` bridged to QML `onXxx` handlers by uniqueness
  - Field water-valves: who reads / writes a given field (`workspace_wiki_resources`)
  - Contract-gap candidates: signals without handlers, read-only fields without writers (`workspace_wiki_contracts`)
  - Honesty first: ambiguous or unresolved references stay labeled as gaps — never faked as resolved edges
- **Incremental updates**: only re-parses files whose content hash changed; edits after a build show a "possibly stale" hint, refresh stays manual
- **Local semantic search**: ships a **Chinese-enhanced** static embedding model (`models/semble-zh-qwen3-soupe1hn2judge-512d-int8`, 31 MB, Model2Vec-style distillation of Qwen3-Embedding-0.6B with LLM-judge supervision). Chinese queries use it automatically (+67% measured nDCG@10 over blink-code on a self-built 110-query set; English at parity; validated on a single production project only — generalization untested, see the model card and `docs/semantic-real-eval.md`). English queries fall back to upstream `blink-code-16M-int8`. First use requires `uvx` (Python toolchain); the model is switchable in settings/UI.
- **Agent tool surface**: `workspace_wiki_locate` / `search_code` / `search_nodes` / `neighbors` / `impact` / `resources` / `contracts` / `region` / `related` / `verify_change` / `projects` — all read-only
- **Automatic takeover**: after the first successful map build, the plugin persistently injects a "Mingbai auto-use rules" system section and writes a managed reminder block into the project's `AGENTS.md` (plus agent.md / project.md / existing CLAUDE.md) — content outside the block is untouched, first modification keeps a `.mingbai-before-map.bak` backup. Deleting project data removes it. Can be disabled (`autoRoute: false` globally, or per-project toggle).

## Installation

Requirements: DeepSeek Harness ≥ 0.3.0-rc.4, Node.js ≥ 24 (uses built-in `node:sqlite`).

```sh
npm install dsh-mingbai        # or: git clone https://github.com/satanail1122/dsh-mingbai.git
```

Then install it in DSH's Plugins page (or ask your agent to use `plugin_manager`) — from the npm package or the cloned directory. A book icon "明白" appears in the left navigation.

First run: open Mingbai → **Add project** → pick a folder → (optional) **Start building map** → generate your project manual. After that, just ask the DSH agent about the project in plain language.

## Configuration (optional)

Works out of the box with `autoRoute: true` only. To customize, add a target row in your profile patch (`~/.dsh/profiles/<profile>/cordis.patch.yml`) — it fully replaces the bundle defaults:

```yaml
- id: workspace-wiki
  config:
    # Root of your personal document library (markdown/CodeWiki sources); defaults to the session cwd
    baseDir: /path/to/your/documents
    autoRoute: true
    sources:
      - id: my-docs
        kind: markdown
        title: My docs
        paths: [docs]
    # Pre-registered projects (equivalent to the "Add project" button)
    projects:
      - id: demo
        title: Demo project
        path: projects/demo
    # Override the embedding model (leave empty for the bundled default)
    semantic:
      modelName: /path/to/local/semantic-model
```

- `markdown` sources: `paths` are article directories; `assetPaths` only whitelists images as link targets.
- `codewiki` sources: reads `CodeWiki.md` and `.codewiki/modules/**/*.md`.
- Project paths may be absolute or relative to `baseDir`. Everything stays on your machine.

## Write boundaries

Mingbai touches **your project directory** in exactly two ways, both one-click reversible via "Delete Mingbai data":

1. After a successful map build, a marked managed reminder block is written into `AGENTS.md` / `agent.md` / `project.md` / (existing) `CLAUDE.md` — content outside the block is never modified; the first change keeps a `.mingbai-before-map.bak` backup;
2. `.dsh-workspace-wiki/` inside the project, written only when you explicitly click "Export" in the AI pages.

Maps, manuals, notes and semantic caches all live in the plugin data directory, never in your repo. RepoWiki analysis writes no caches or reports into the analyzed project.

## Data safety & limits

- Articles, images and source are served only through same-origin read-only routes behind normal DSH session auth; requests can only reference registered IDs, and path resolution validates real paths against allowed roots.
- Markdown rendering disables raw HTML; link/image sources are allow-list classified; dangerous protocols blocked; remote images never auto-loaded.
- RepoWiki is static analysis only: results never claim runtime behavior. Unresolved calls, low confidence and truncation are displayed; edges are never drawn without confirmed evidence.
- Sensitive-file exclusion relies on path/filename rules, not content-level secret scanning — don't keep secrets in analyzed sources.
- AI-generated content may err; every claim carries citations for review. No team sync, no background Git auto-update, no Mermaid/math rendering.

## Development & verification

```sh
pnpm install                      # dev deps only (esbuild / markdown-it / react)
node scripts/build-client.mjs     # rebuild client.js (artifact is committed)
node --test tests/*.test.mjs      # full test suite (123 tests)
node tests/eval/myim/score.mjs    # golden-set scoring (needs local map data, skips otherwise)
```

Layout:

- `index.js`, `lib/`: host plugin, content index, auth API, RepoWiki analysis, deep map, semantic search, agent tools
- `src/client/`, `client.js`: React sources and the single-file build artifact
- `vendor/project-compass/`: pinned MIT static-analysis core (see `THIRD_PARTY_NOTICES.md`)
- `vendor/tree-sitter/`: Tree-sitter runtime and grammar WASM
- `models/`: bundled Chinese semantic model (model card in its README, with an honest evaluation scope)
- `tests/`: automated tests and eval sets; `docs/`: design and evaluation records

## Changelog

Release notes live in [CHANGELOG.md](CHANGELOG.md) (Chinese-first). Current 1.1.0: pure-Node millisecond retrieval (no Python required), broader multi-language call graph, living-doc Wiki with precise Git-diff staleness tracking.

## Contributing

One person can only do so much — contributions are very welcome. Public repo means anyone can **fork + Pull Request** without asking:

- Setup and the five design boundaries: [CONTRIBUTING.md](CONTRIBUTING.md)
- **Most valuable contribution**: run the evaluation on **your own project** and share results (negative ones welcome) via the [evaluation template](../../issues/new?template=evaluation_report.yml)
- Bugs / features: [Issues](../../issues) (templated); security issues: please report privately per [SECURITY.md](SECURITY.md)
- Community standards: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

## License

MIT — see [LICENSE](LICENSE). Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
