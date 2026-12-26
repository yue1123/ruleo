---
name: ruleo
description: ruleo 命令行（`pnpm ruleo`、`ruleo`、`ru`，包名 @ruleo/cli）的使用手册：什么情况用哪个命令、结果怎么读、没有终端时要注意什么。用户提到 ruleo 命令时使用；在装了 @ruleo/cli 的项目里，要跑检查、只查这次改动影响到的包、看有哪些包和分层、找某个包的脚本来运行、升级依赖或提取 catalog、用生成器新建页面或组件、新增或改了 package.json 脚本后配 turbo、查改 i18n 文案、同步团队的 rules / skills / MCP / hooks、从模板创建或升级项目时，也用它。末尾有其他 @ruleo/* 包（各项配置、frame、tailwind-utilities）的简要索引，想知道某个包管什么、去哪看说明时查。不讲业务代码怎么写。
---

# ruleo 命令行

这一页是索引，每个命令怎么用写在 `references/` 里。参数的完整列表以 `--help` 为准：

```sh
pnpm ruleo --help                 # 全部命令
pnpm ruleo deps update --help     # 某条子命令的参数
```

## 怎么调用

| 情况                                     | 写法                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------- |
| 根目录 `package.json` 里有 `@ruleo/cli`  | `pnpm ruleo <命令>`，在仓库的哪个目录运行都一样                         |
| 项目里没有，但全局装了（`ruleo` 能运行） | `ruleo <命令>`，下面的例子去掉 `pnpm`                                   |
| 都没有                                   | 用 `package.json` 里现成的脚本；需要 ruleo 时问用户要不要装，不要自己装 |

## 什么情况用哪个命令

找到要用的命令，**先读右边那篇再运行**：里面有完整的流程、例子、没有终端时要写哪些参数、哪些步骤要用户同意。

| 要做什么                                            | 命令                                                                                        | 说明                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 新建页面、组件、接口模块等常用代码                  | `pnpm ruleo generate list`，再 `pnpm ruleo generate new`                                    | [generate](references/generate.md)             |
| 新建模板仓库；写、改生成器                          | `pnpm ruleo templates init <目录>`                                                          | [generators](references/generators.md)         |
| 改完代码跑检查；交付前完整检查                      | `pnpm ruleo check --changed`、`pnpm ruleo check`                                            | [check](references/check.md)                   |
| 有哪些包、新代码放哪层、能引用哪些层                | `pnpm ruleo info`                                                                           | [info](references/info.md)                     |
| 列出脚本、运行某个包的脚本                          | `pnpm ruleo run <包> <脚本>`                                                                | [run](references/run.md)                       |
| 看哪些依赖能升、升级、提取到 catalog                | `pnpm ruleo deps list`、`pnpm ruleo deps update`、`pnpm ruleo deps catalog`                 | [deps](references/deps.md)                     |
| 新增、改了 `package.json` 的脚本之后                | `pnpm ruleo turbo-discover`                                                                 | [turbo-discover](references/turbo-discover.md) |
| 查、改界面文案                                      | `pnpm ruleo i18n <x18n 的命令>`                                                             | [i18n](references/i18n.md)                     |
| 同步团队的 rules、skills、MCP、hooks，推回改动      | `pnpm ruleo ai status`、`pnpm ruleo ai pull`、`pnpm ruleo ai push`                          | [ai](references/ai.md)                         |
| 从模板创建项目；让项目跟上新模板                    | `pnpm ruleo create <目录>`、`pnpm ruleo upgrade-template`                                   | [create](references/create.md)                 |
| 更新 ruleo、看更新日志、报 ruleo 的 bug、装命令补全 | `pnpm ruleo self-update`、`pnpm ruleo changelog`、`pnpm ruleo bug`、`pnpm ruleo completion` | [maintenance](references/maintenance.md)       |

项目可以用插件加自己的命令和检查，不在这张表里，以 `pnpm ruleo --help` 列出来的为准。

## 结果怎么读

| 退出码 | 意思                                                                   |
| ------ | ---------------------------------------------------------------------- |
| `0`    | 通过。也可能带着警告（`⚠`），正文里会列出来                            |
| `1`    | 命令正常跑完，发现了问题：检查没过、有冲突、和团队仓库有差别           |
| `2`    | 命令本身出错：参数或配置写错、工具没装。改命令或配置，不是去改业务代码 |

- 报错的第一行就是改法，照着做
- 要用程序处理结果时加 `--json`：stdout 上只有一份 JSON，报错也是，`error.code` 是稳定的
- 想先看改动再决定时加 `--patch`：不写文件，只输出 git diff，在仓库根目录用 `git apply` 应用。支持它的有 `turbo-discover`、`deps update`、`deps catalog`、`generate new`、`upgrade-template`
- 没有终端时不提问，缺参数直接报错；报错里写明要补什么

`run` 和 `i18n` 例外：它们把输出和退出码原样交给脚本、x18n，上面的退出码不适用。

## 其他共享包

这里只指路。项目装了哪些看 `package.json`；用法读 `node_modules/@ruleo/<包>/README.md`，以装着的版本为准（`eslint-config` 没有 README）。

| 包                          | 管什么                                           | 在项目里的位置                       | 对应的检查                    |
| --------------------------- | ------------------------------------------------ | ------------------------------------ | ----------------------------- |
| `@ruleo/eslint-config`      | 代码规则（oxlint 和 ESLint）                     | `eslint.config.ts`、`.oxlintrc.json` | `pnpm ruleo check lint`       |
| `@ruleo/stylelint-config`   | 样式规则                                         | `stylelint.config.ts`                | `pnpm ruleo check lint:style` |
| `@ruleo/depcruise-config`   | 分层、依赖方向和依赖卫生                         | `.dependency-cruiser.ts`             | `pnpm ruleo check depcheck`   |
| `@ruleo/ts-config`          | tsconfig 预设，按 Vue、React、Node 分            | `tsconfig*.json` 的 `extends`        | `pnpm ruleo check typecheck`  |
| `@ruleo/vite-config`        | Vite 的构建约定和测试默认值                      | `vite.config.ts`                     | —                             |
| `@ruleo/lefthook-config`    | 提交、推送时的 Git hooks                         | `lefthook.yml`                       | `git commit`、`git push`      |
| `@ruleo/frame`              | 逐帧执行：先读 DOM、再计算、最后写 DOM           | 业务代码里 `import`                  | —                             |
| `@ruleo/tailwind-utilities` | Tailwind v4 工具类，目前是扩大点击范围的 `hit-*` | 引入 Tailwind 的 CSS 文件            | —                             |

想知道一个文件实际生效哪些 lint 规则，运行 `pnpm exec eslint --print-config <文件>`。
