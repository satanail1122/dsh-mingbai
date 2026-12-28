# 参与贡献 / Contributing

感谢你想让「明白」变得更好！公开仓库默认就欢迎贡献：**fork 本仓库 → 建分支 → 提交 → 发 Pull Request** 即可，无需申请权限。本文说明怎么上手、哪些方向最缺人、以及必须守住的几条工程底线。

Thanks for helping make Mingbai better! This public repo already accepts contributions via the standard **fork → branch → commit → Pull Request** flow — no permission needed. This guide covers setup, where help is most needed, and the non-negotiable design boundaries.

## 开发环境 / Setup

要求：Node.js ≥ 24（插件运行依赖内置 `node:sqlite`）、pnpm、以及用于验证插件行为的 DeepSeek Harness（DSH ≥ 0.3.0-rc.4）。纯逻辑改动只需 Node 即可跑测试。

```sh
git clone https://github.com/satanail1122/dsh-mingbai.git
cd dsh-mingbai
pnpm install                 # 仅开发依赖（esbuild / markdown-it / react）
node --test tests/*.test.mjs # 全量测试，应先看到全绿
node scripts/build-client.mjs# 改过 src/client/ 后重建 client.js
```

在 DSH 里验证真实行为：插件页「从本地目录安装」选择本仓库目录（或让助手用 `plugin_manager` 安装），改动后重载插件。UI 改动建议开一个新会话实测「添加项目 → 建图 → 定位」。

## 提交 PR / Making a PR

1. 从 `main` 切一个描述性分支（如 `fix/stale-after-map-build`）。
2. 一个 PR 只做一件事；无关格式化不要混进来。
3. 改了行为就补/改测试；`node --test tests/*.test.mjs` 必须全绿（CI 也会跑）。
4. 改了 `src/client/` 必须把重建出的 `client.js` 一起提交（产物入库，用户 clone 即用）。
5. PR 描述里写清：**改了什么、为什么、怎么验证**。有对应 issue 就 `Closes #编号`。
6. 尽量小而聚焦的 PR 更容易被合并；大改动先开一个 issue 讨论方向。

## 必须守住的底线 / Design boundaries

这些是这个插件的核心价值，任何 PR 都不能破坏：

- **全本地、不上传源码**。静态分析、地图、语义索引都在本机数据目录完成。禁止新增把项目内容发往外部服务的调用（AI 生成是唯一例外，且只在用户显式点击后通过 DSH 的 `llm` 服务走当前模型）。
- **写盘边界最小**。对「用户项目」只允许写带标记的受管提醒块（首次修改留 `.mingbai-before-map.bak`），以及用户主动「导出」时的 `.dsh-workspace-wiki/`。地图、说明、笔记一律存插件数据目录。
- **诚实优先于好看**。歧义、未解析、低置信度、截断必须如实标为候选/缺口，**不许伪装成已解析的边或编造定位**。宁可说「不确定」。
- **Agent 工具权限严格分级**。9 个查询类 `workspace_wiki_*` 工具保持纯只读，不得引入网络请求或任意文件读取；`workspace_wiki_propose_knowledge` 与 `workspace_wiki_verify_change(action=record_feedback)` 仅允许写插件本地数据目录的待审草稿箱与反馈表，绝不直接改动正式 Wiki 或项目源码。
- **变更检测不自我触发**。明白自己写进项目的文件（提醒块等）不算「源码有更新」；改动这块逻辑要跑 `tests/stale-scope.test.mjs`。

## 最缺贡献的方向 / Where help is needed

- **在更多项目上跑评测**（最高价值）。当前中文模型只在**一个生产项目**（麒麟系统的 Qt/Go IM 客户端）+ 一个自建 110 题双语集上验证过，泛化未测。如果你在不同语言/领域（web 前端、Java/Rust/C#、微服务、超大 monorepo）实测过，欢迎按 `docs/semantic-real-eval.md` 的口径提交结果，或补充 `tests/eval/` 题册——哪怕只是「在我项目上没变好」也是宝贵数据。
- **新语言/框架解析**。`vendor/project-compass/` + `lib/deep-map.js` 的语法抽取与调用绑定；`lib/` 下有 QML/Qt、Go 的专用适配可参考扩展。
- **非程序员体验**。文案、说明书结构、`src/client/` 交互。项目以中文为主，也欢迎国际化。
- **语义模型**。蒸馏配方、训练数据、评测脚本（`scripts/semantic-ab.mjs`）的改进。
- **文档与用例**。`docs/` 记录设计与评测；README 欢迎补充真实使用场景。

## 提交代码之外 / Other ways to contribute

- 报 bug、提功能请求：开 [Issue](../../issues)（有模板）。
- 参与讨论、分享用法：仓库 Discussions。
- 扩散：在 DSH 社区介绍它，或反馈你踩到的坑。

## 沟通 / Conduct

友善、具体、对事不对人。我们欢迎不同水平的贡献者；提问和 partial PR 都很受欢迎。参与者行为准则见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。发现安全问题请按 [SECURITY.md](SECURITY.md) 私了报告，不要公开 issue。

## 许可 / License

向本仓库提交即表示你同意你的贡献以 MIT 许可证发布。
