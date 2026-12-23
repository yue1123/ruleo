# 参考

这里按条目列出每个包的规则、预设和选项，用来查找。怎么接入、怎么处理报错，见 [指南](/guide/)。

## 入口和选项 {#entries}

每个包在项目里的写法都不一样，这是有意的：各自沿用所基于工具的原生写法，不另学一套。

| 包                          | 项目里怎么写                                                                      | 选项在哪里                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `@ruleo/ts-config`          | tsconfig 里 `"extends": "@ruleo/ts-config/xxx.json"`                              | [tsconfig 预设](./typescript)                                                                              |
| `@ruleo/eslint-config`      | `defineConfig(选项, ...你自己的 flat config)`                                     | [定制规则](/guide/eslint/customize)                                                                        |
| `@ruleo/stylelint-config`   | `defineConfig({ rules, overrides, ignoreFiles, extends, plugins })`，只有一个参数 | [定制规则](/guide/stylelint/customize)，为什么和 ESLint 不同见 [决策](/design/decisions/stylelint)         |
| `@ruleo/depcruise-config`   | `defineConfig({ framework, rules, ... })`                                         | [定制规则](/guide/depcheck/customize)                                                                      |
| `@ruleo/vite-config`        | `plugins: [conventions(选项)]`                                                    | [conventions() 选项](./vite/conventions)                                                                   |
| `@ruleo/tailwind-utilities` | CSS 里 `@import '@ruleo/tailwind-utilities'`，没有选项                            | [热区](./tailwind/hit-area)                                                                                |
| `@ruleo/frame`              | 业务代码里 `import { frame, cancelFrame } from '@ruleo/frame'`，没有选项          | [@ruleo/frame](./frame)                                                                                    |
| `@ruleo/lefthook-config`    | `lefthook.yml` 里 `extends`，用 `exclude_tags` 关闭规则                           | [配置与定制](/guide/git-hooks/configuration)                                                               |
| `@ruleo/cli`                | 命令行 `ruleo`：`check`、`info`、`turbo-discover`、`create`、`generate` 等        | [ruleo 的命令](/cli/reference)、[插件 API](/cli/plugin-api)、[turbo-discover 的参数](/guide/turbo#options) |
| `@ruleo/create`             | `pnpm create @ruleo`，等同于 `ruleo create`；模板仓库里的 `templates.json`        | [创建项目](./create)                                                                                       |

## 规则 {#rules}

| 包        | 规则列表                                                                                             | 怎么组合起来的                             |
| --------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| ESLint    | [Lint 规则](./eslint/rules)：每条规则的执行者、级别、选项和正反例，构建时从规则配置生成              | [规则集的构成](./eslint/ruleset)           |
| Stylelint | 继承 stylelint 官方 recommended 系列，加上属性顺序和 [减弱动态效果](./stylelint/reduced-motion)      | [规则集的构成](./stylelint/ruleset)        |
| 依赖检查  | [Vue 预设](./depcheck/vue)、[React 预设](./depcheck/react)，两者共有的 [通用规则](./depcheck/common) | 每个预设页的「分层」一节                   |
| Git hooks | [Git hooks 规则](./git-hooks/rules)：pre-commit 和 commit-msg 的每条规则                             | [工作原理](/design/git-hooks/how-it-works) |

Vite 的报错没有单独的列表，全部报错和改法见 [处理 Vite 报错](/guide/vite/fixing)。
