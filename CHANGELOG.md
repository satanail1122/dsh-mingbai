# 更新日志 / Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 格式与语义化版本。
条目以中文为主，关键技术名保留英文。

## [1.1.0] - 2026-12-28

### 新增

- **纯 Node 毫秒级检索**：直读随包 Model2Vec Int8 静态向量表 + SQLite FTS5 全文索引，不再依赖 Python / uvx 等外部运行时；无内存快照时也能直接 `locate`
- **多语言深度图扩展**：JS/TS 箭头函数与 ES/CJS/tsconfig 别名绑定（`lib/bind-js-ts.js`）、Python 跨文件绑定（`lib/bind-python.js`）；补齐 fetch 方法与多框架路由分组契约
- **活文档 Wiki**：AI 证据包直连深度地图（`lib/ai-map-evidence.js`）；离线 Mermaid 渲染与节点点击跳转源码；分层页面树与模块关系网
- **`mingbai.plan.yaml`** 页面规划文件：自定义说明书要写哪些页、关注哪些模块（`lib/wiki-plan.js`）
- **Git commit diff 精准增量更新**：只让受影响文件相关的页面变陈旧，无关改动不触发重生成（`lib/git-diff.js`）
- 小白 / 开发者双受众模式
- 历史回归自动预警：改动曾出过问题的位置时，定位结果附带回归提示
- 受控待审草稿箱：Agent 提交的知识建议进入待审队列，用户一键批准才入库，绝不直接改文档

### 变更

- Agent 工具面收敛至 10 个，定位与语义检索优先
- 根目录收口：默认只维护 `AGENTS.md`，明白写入的提醒块支持零残留清理
- 语义模型统一为随包离线单模型（用户无需任何额外下载或配置即可用中文语义检索）

### 修复

- SQLite 启用 WAL 模式并节流进度写盘，重建地图时读查询不再被阻塞
- 修复检索缓存顺序与相对路径解析问题
- 清理历史遗留的项目硬编码，仓库对任意项目通用

### 测试

- 136 项测试全绿；新增多语言绑定、Wiki 生成、回归预警、Git diff 增量等套件

## [1.0.0] - 2026-12-23

首次开源发布。

### 新增

- **明白代码地图**：多语言符号 / 导入 / 调用 / 路由静态解析，统一 IR 与依赖知识图谱，支持增量更新与内容哈希缓存
- **项目说明书**：ONBOARDING / ARCHITECTURE / MODULE_MAP / KEY_FLOWS / GETTING_STARTED 入门文档，全部结论附 `file:line` 证据，支持 Mermaid 图
- **带引用的项目问答**：本地 BM25 + 向量混合检索 + 重排，答案可追溯到源码位置
- **编程助手自动接管**（`mingbai:auto-route`）：在 DSH 任意会话中，按项目清单自动提示助手第一步使用 `workspace_wiki_locate`；可在设置中关闭
- **随包中文语义模型** `semble-zh-qwen3-soupe1hn2judge-512d-int8`：自训 Model2Vec 静态蒸馏（512 维 / Int8），中文代码检索 nDCG@10 相对默认模型 +67%；评测方法与已知局限见模型卡
- 项目式管理界面：项目卡片、手动建图、删除确认（勾选后生效）、定位试跑、生成模型可选
- 全部数据本地存储，无任何网络上传；删除明白资料不会触碰源代码文件

[1.1.0]: https://github.com/satanail1122/dsh-mingbai/releases/tag/v1.1.0
[1.0.0]: https://github.com/satanail1122/dsh-mingbai/releases/tag/v1.0.0
