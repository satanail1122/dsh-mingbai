# 明白（Mingbai）· 你的项目说明书与编程助手记忆

[English](README.en.md) | 中文

> DeepSeek Harness 插件：给每个项目建一张本地代码地图 + 一份你看得懂的说明书，并让 DSH 编程助手**自动**先用它——你不用提「明白」，也不用教它用什么工具。

明白全程在你本机工作：静态分析、地图、语义索引都存在插件自己的数据目录（`~/.dsh/workspace-wiki-data/`），不上传源码、不写你的项目（唯一例外见「写盘边界」）。

## 它解决什么

普通用户（不是程序员也行）遇到「这个功能为什么不对 / 我想改成什么样」，直接对 DSH 助手说大白话：

1. **自动定位**：助手第一动作就查代码地图（`workspace_wiki_locate`），返回有 `文件:行号` 证据的候选位置、调用上下游和验收清单，而不是先瞎 grep。
2. **看得懂的说明书**：一键生成 4 篇非程序员向文档（项目速览 / 使用指南 / 改动影响 / 注意事项）+ 原子知识卡片，全部带源码引用，可编辑、可回滚、增量更新时保护人工修订。
3. **跨会话记忆**：你的目标、术语、笔记会被注入到该项目的所有 DSH 会话，不用每次重讲背景。

## 核心能力

- **深度代码地图**（手动点「开始建立地图」才构建，打开页面不会自动跑；SQLite WAL 模式 + 进度节流）
  - Tree-sitter 多语言：TS/JS（含箭头函数/组件）、Python、Go、Java、Rust、C/C++、C#、Dart、Vue + QML 专用适配器
  - 跨文件调用绑定：Go（`go.mod` + import 别名）、JS/TS（ES/CJS import + `tsconfig.json` `paths` 别名）、Python（绝对与相对 import）以及 Qt/QML 信号与 `Q_INVOKABLE` 桥接
  - 字段水闸与多框架契约：查共享字段读写（`workspace_wiki_resources`）、HTTP 路由与前端 `fetch`（含 POST/PUT/DELETE 方法与路由分组、Spring/Axum/FastAPI/Gin）及配置键契约缺口（`workspace_wiki_contracts`）
  - 诚实原则：歧义与未解析保留为「缺口」，不伪装成已解析的边
- **毫秒级纯本地混合检索（零 Python/`uvx` 依赖）**：内置纯 Node.js Model2Vec 静态向量引擎直读随包 31 MB 中英统一模型（`models/semble-zh-qwen3-soupe1hn2judge-512d-int8`）+ SQLite FTS5 全文索引与 Int8 量化向量矩阵，建图时增量索引，热查询毫秒级响应且 100% 离线可用；仅当用户手配外部神经网络模型时才回退 `semble` CLI
- **深度地图驱动的活文档 Wiki**：AI 说明书与知识卡片直接读取深度地图拓扑、核心节点、水闸与契约事实；支持全语法离线 Mermaid 架构图/时序图（点击图节点直跳源码）、分层目录树、模块关系网（`depends_on` / `related_to`）、`mingbai.plan.yaml` 生成规划，以及基于 Git commit diff 的精准增量更新（改动无关文件不误标旧）
- **双受众模式 & 10 个高内聚 Agent 工具**：支持按项目切换「小白模式 / 开发者模式」；暴露 `workspace_wiki_locate` / `search_code` / `search_nodes` / `neighbors` / `resources` / `contracts` / `verify_change`（含历史回归预警 `pastRegressions`）/ `wiki` / `projects` 9 个只读查询工具，以及 1 个受控草稿提议工具 `workspace_wiki_propose_knowledge`（只写待审收件箱，绝不直接改正式文档，需用户在界面一键批准入库）
- **自动接管与最小写盘**：首次建图成功后常驻注入「明白 · 自动使用规则」，默认只在项目根 `AGENTS.md` 写入受管提醒块（已有 `CLAUDE.md` / `agent.md` / `project.md` 时同步），删除项目资料时彻底删净空壳文件与残留备份。可在设置里关闭（`autoRoute: false`）。

## 安装

要求：DeepSeek Harness ≥ 0.3.0-rc.4，Node.js ≥ 24（使用内置 `node:sqlite`）。

```sh
git clone https://github.com/satanail1122/dsh-mingbai.git
```

然后在 DSH 的「插件」页（或让助手用 `plugin_manager`）从本地目录安装：选择 clone 下来的目录即可。安装后左侧导航出现书本图标「明白」。

首次使用：打开「明白」→「添加项目」→ 选一个项目文件夹 →（可选）点「开始建立地图」→ 在「我的项目说明」点生成。之后在 DSH 对话里直接用大白话问该项目的问题。

## 配置（可选）

插件开箱即用，默认配置只有 `autoRoute: true`。需要自定义时，在 profile 层 patch（`~/.dsh/profiles/<你的profile>/cordis.patch.yml`）为目标行补一段 `config`（会整体替换 bundle 默认）：

```yaml
- id: workspace-wiki
  config:
    # 个人文档库根目录（工作文档 / CodeWiki 来源用），默认当前工作区
    baseDir: /path/to/your/documents
    autoRoute: true
    # 静态文档来源（可选）
    sources:
      - id: my-docs
        kind: markdown
        title: 我的文档
        paths: [docs]
    # 预登记项目（可选；UI 里「添加项目」等效）
    projects:
      - id: demo
        title: 示例项目
        path: projects/demo
    # 语义模型覆盖（可选；留空用内置默认，UI 里也有下拉可切换）
    semantic:
      modelName: /path/to/local/semantic-model
```

- `markdown` 来源：`paths` 是纳入文章的目录，`assetPaths` 只授权其中的图片作为链接目标。
- `codewiki` 来源：读取 `CodeWiki.md` 与 `.codewiki/modules/**/*.md`。
- 项目路径可为绝对路径或相对 `baseDir`；所有内容留在本机。

## 写盘边界

明白对**你的项目目录**只做两件事，且都可一键撤销（「删除明白资料」）：

1. 建图成功后默认只在项目根 `AGENTS.md` 写入一段带标记的受管提醒块（若仓库已有 `CLAUDE.md` / `agent.md` / `project.md` 才一并同步）——块外内容不动，首次修改前备份 `.mingbai-before-map.bak`，删除资料时清理干净空壳文件与残留备份；
2. 只有你在 AI 页面点「导出」时，才写入项目内 `.dsh-workspace-wiki/`。

地图、说明、笔记、语义缓存全部存插件数据目录，不写进仓库。RepoWiki 分析不向目标项目写缓存或报告。

## 数据安全与边界

- 文章、图片和源码只通过同源、需正常 DSH 会话认证的只读路由获取；请求只能引用登记过的 ID，路径解析会校验真实路径与允许根目录。
- Markdown 关闭原始 HTML；链接/图片来源经允许列表分类；危险协议被阻止；远程图片不自动加载。
- RepoWiki 只做静态分析：结果不代表运行时行为；未解析调用、低置信度、截断都会在界面明示，没有已确认的边就不画猜测连接。
- 敏感文件排除依赖路径/文件名规则，不是内容级密钥扫描——不要把密钥写进待分析的源码。
- AI 生成内容可能出错，均带引用供复核；Mermaid 架构图已实现全本地离线渲染（`securityLevel: 'strict'`，零外链），不提供团队云同步与后台常驻自动更新。

## 开发与验证

```sh
pnpm install                      # 仅开发依赖（esbuild / markdown-it / mermaid / react）
node scripts/build-client.mjs     # 重建 client.js（已提交产物）
node --test tests/*.test.mjs      # 全量测试（136 项）
node tests/eval/myim/score.mjs    # 金标评测（需本机已有对应地图数据，否则跳过）
```

主要目录：

- `index.js`、`lib/`：Host 插件、内容索引、认证 API、RepoWiki 分析、深度地图、语义检索、Agent 工具
- `src/client/`、`client.js`：React 源码与单文件构建产物
- `vendor/project-compass/`：固定版本的 MIT 静态分析核心（见 `THIRD_PARTY_NOTICES.md`）
- `vendor/tree-sitter/`：Tree-sitter 运行时与语法 WASM
- `models/`：随包中文语义检索模型（模型卡见目录内 README，训练与评测口径如实标注）
- `tests/`：自动测试与评测题册；`docs/`：设计与评测记录

## 更新日志

版本变更记录见 [CHANGELOG.md](CHANGELOG.md)。当前版本 1.1.0：纯 Node 毫秒级检索（不再依赖 Python）、多语言深度图扩展、活文档 Wiki 与 Git diff 精准增量更新。

## 许可

MIT，见 [LICENSE](LICENSE)。第三方组件许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 参与贡献

一个人能做的有限，欢迎一起把它做得更好——公开仓库默认就可以 **fork + Pull Request**，无需申请权限：

- 上手与工程底线：[CONTRIBUTING.md](CONTRIBUTING.md)（环境、测试、必须守住的设计约束）
- **最有价值的贡献**：在**你自己的项目**上实测后，用 [评测结果模板](../../issues/new?template=evaluation_report.yml) 分享数据——当前中文模型只在单一生产项目验证过，泛化效果未知，「在我项目上没变好」同样宝贵
- 报 bug / 提功能：[Issues](../../issues)（有模板）；安全问题请按 [SECURITY.md](SECURITY.md) 私下报告
- 社区规范：[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
