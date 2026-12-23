# Third-party notices

This bundle includes or builds upon the following MIT-licensed software.

## markdown-it

- Project: https://github.com/markdown-it/markdown-it
- Version bundled into `client.js`: 14.3.4
- License: MIT — full text in `vendor/markdown-it-LICENSE.txt`.
- Use: safe offline Markdown rendering in the client. Raw HTML is disabled by this plugin.

## Project Compass static analysis core

- Project: `dsh-project-compass` 0.1.2, Copyright (c) 2026 Peixin
- Vendored at: `vendor/project-compass/`
- License: MIT — full text in `vendor/project-compass/LICENSE`.
- Use: deterministic scanning, parsing, IR, dependency graphs, flows and reporting models for RepoWiki.
- Changes: the vendored files are unmodified upstream library files. This plugin calls only the in-memory analysis entry points with disk caching disabled and supplies its own UI/API projections. The upstream LLM, tools and host plugin entry are not executed.

## Development-only tools

`esbuild` is used only to produce the committed `client.js`; it is not required at runtime.
