# 介绍

ruleo 是一套前端项目的基建标准：类型、lint、样式、依赖方向、构建、提交，每一项都做成一个共享的 npm 包。项目安装后写一行配置就能用上；规则有改进时，升级包版本就能拿到。

这些约定不只写在文档里，而是写成工具检查：编辑器里能看到，提交和 CI 时会被拦下。人和 AI agent 写的代码过的是同一套检查，每条报错都写明「应该怎么改」。为什么这样设计，见 [设计总览](/design/)。

## 包一览 {#packages}

| 包                       | 管什么                                                         | 文档                            |
| ------------------------ | -------------------------------------------------------------- | ------------------------------- |
| `@ruleo/ts-config`        | 共享的 tsconfig：严格模式，按 React / Vue、应用 / 组件库分预设 | [TypeScript 配置](./typescript) |
| `@ruleo/eslint-config`    | 脚本的 lint 规则，oxlint 先跑一部分、ESLint 跑其余             | [ESLint](./eslint/)             |
| `@ruleo/stylelint-config` | 样式的正确性、属性顺序、减弱动态效果                           | [Stylelint](./stylelint/)       |
| `@ruleo/tailwind-config`  | Tailwind CSS v4 的项目通用工具类：热区                         | [Tailwind](./tailwind)          |
| `@ruleo/depcruise-config` | 文件之间的引用：分层方向、循环依赖、依赖卫生                   | [依赖检查](./depcheck/)         |
| `@ruleo/vite-config`      | Vite 约定：路径别名、带类型的环境变量、构建元数据、测试默认值  | [Vite](./vite/)                 |
| `@ruleo/lefthook-config`  | Git hooks：提交时检查并修复暂存的文件、检查提交信息            | [Git hooks](./git-hooks/)       |
| `@ruleo/turbo-config`     | `turbo-discover`：检查 Turborepo 的任务配置，只用于 monorepo   | [turbo-discover](./turbo)       |
| `@ruleo/create`           | `create-ruleo`：从模板仓库创建已接好上面全部规范的新项目        | [创建项目](./create/)           |

各包之间没有强制依赖，可以只接入其中几个。一起用时，它们按 [检查在哪里运行](./workflow) 分工。已发布的版本和 README 见 [Packages](/packages/)。

## 从哪里开始读 {#where-to-start}

**新建项目**：用 [创建项目](./create/) 生成，生成的项目已经接好全部规范。

**第一次给已有项目接入**：按 [快速开始](./getting-started) 一次接入全部，或者只看某个包的「接入项目」页。接入后配好 [编辑器](./editor)。

**在已接入的项目里写代码**：碰到报错时，看对应包的「处理报错」页；想查某条规则为什么这样要求，到 [参考](/reference/) 里按规则名找，比如 [Lint 规则](/reference/eslint/rules)。

**想知道为什么这样设计，或者要修改这些包**：先读 [设计总览](/design/) 和 [架构决策](/design/decisions/)，再按 [贡献](/contributing/) 里的说明开发。
