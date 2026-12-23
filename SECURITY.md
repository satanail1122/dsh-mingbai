# 安全策略 / Security Policy

## 报告安全问题 / Reporting a vulnerability

**请勿公开提 issue。** 通过 GitHub 私有安全 advisories 报告（仓库页 Security → Report a vulnerability），或邮件联系仓库所有者（GitHub 个人主页有公开邮箱入口）。

Do **not** open a public issue. Report via GitHub private security advisories (repo page → Security → Report a vulnerability).

## 本项目的安全边界 / What counts as a security issue

「明白」的核心承诺是**全本地、只读、最小写盘**。以下情况都算安全问题：

- 任何把用户项目源码/文档内容发往外部服务的调用（AI 生成除外——它只在用户显式点击后通过 DSH 宿主 `llm` 服务走用户自己配置的模型）
- Agent 工具（`workspace_wiki_*`）或 HTTP 路由读取/写入登记范围之外的文件（路径穿越、真实路径校验绕过）
- 对未授权目录的写盘（合法写入仅限：带标记的受管提醒块 + 用户主动导出的 `.dsh-workspace-wiki/`）
- Markdown 渲染中原始 HTML / 危险协议 / 远程图片加载的绕过

## 支持版本 / Supported versions

| 版本 | 支持 |
|---|---|
| 1.x | ✅ |

## 备注 / Notes

静态分析对敏感文件的排除基于路径/文件名规则，**不是**内容级密钥扫描——不要把密钥写进待分析源码，这属于使用前提而非漏洞。
