# 介绍

`@ruleo/eslint-config` 是一套共享的 lint 规则。项目里写一行 `defineConfig(...)`，就能用上 JavaScript、TypeScript、import、排序、测试、React / Vue 等五百多条规则。执行时 oxlint 和 ESLint 分工：oxlint 先跑一批常见规则，ESLint 跑剩下的。

## 它解决什么问题

项目约定（只用命名导出、类型导入写 `import type`、不准留 `.only`）如果只写在文档或 CLAUDE.md 里，就要靠人和 AI agent 自觉遵守。写成 lint 规则后，每次检查都会执行：编辑器里写代码时能看到，提交和 CI 时会被拦下。

规则越多，有两个问题越明显：

1. **每个项目各配一份，越改越不一样。** 本包把规则集中维护在一处，项目只引用它，升级包就能拿到规则的更新。
2. **越来越慢。** AI agent 每改一次代码都会跑 lint，慢了大家就不想跑。所以 lint 分两段执行：

```mermaid
flowchart LR
  run([pnpm lint]) --> ox[oxlint<br/>约 80 条常见规则<br/>很快，先给反馈] --> es[ESLint<br/>其余 400 多条<br/>开启缓存]
  class ox ghHit
```

oxlint 是 Rust 写的，很快，但还不支持全部 ESLint 插件。所以规则以 ESLint 配置为准，oxlint 只是先跑其中一部分：同一条规则只由一个工具执行，不会报两次。

## 特性

- 一行 `defineConfig` 引入全部规则，React、Vue 按包开启
- oxlint 先跑，常见错误几秒内发现；oxlint 已经跑过的规则，ESLint 自动关掉
- import 排序、类型导入、未使用的 import 等大部分问题可以自动修复
- 「压掉检查」的写法都要写明原因，review 时一眼能看到
- 自己加的规则有类型提示，规则名、选项写错时编辑器直接报错
- 格式交给 Prettier，lint 报错只关心代码本身
- 每条规则在各类文件上由谁执行、级别和选项都有快照测试，[Lint 规则](/rules/) 页列出全部规则和正反例

## 从哪里开始读

- 第一次接入：[快速开始](./getting-started)
- 每天写代码时会遇到什么、报错了怎么处理：[日常使用](./daily-use)
- 想加规则、放宽某类文件、不用 oxlint：[配置与定制](./configuration)
- 想知道规则是怎么组合、怎么分工的：[工作原理](./how-it-works)
