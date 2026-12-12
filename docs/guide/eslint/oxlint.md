# 与 oxlint 分工

`pnpm lint` 由 oxlint 和 ESLint 接力完成，同一条规则只由其中一个执行。平时不用关心这个分工。想调整的规则由 oxlint 执行，或者好奇两个工具的关系时，再读这一页。

ESLint 插件全但慢，oxlint 快但不支持一部分插件（perfectionist 排序、`@eslint-react`、Vue 模板规则等）。所以规则以 ESLint 的配置为准，oxlint 只先跑最常见的一批。

## 怎么分的 {#how}

```mermaid
flowchart LR
  rc[.oxlintrc.json<br/>规则来自 extends 的那份配置] --> ox[oxlint<br/>执行这些规则]
  rc -->|ESLint 启动时读取| es[ESLint<br/>关掉这些规则，执行其余的]
  class rc ghHit
```

分工由 `.oxlintrc.json` 一个文件决定。oxlint 执行它开启的规则；ESLint 启动时读同一个文件，把这些规则关掉，只执行其余的。你在 `.oxlintrc.json` 里增删规则，ESLint 会跟着变，不用两边同步。

`extends` 的那份配置在共享包里。它开启 oxlint 的 `correctness` 一类规则，也就是「几乎可以肯定写错了」的代码，比如自己赋值给自己、`if` 和 `else if` 写了相同的条件。另外单独加了两条：`unicorn/prefer-ternary` 和 `@typescript-eslint/consistent-type-imports`。

| 文件   | oxlint 执行 | ESLint 执行 |
| ------ | ----------- | ----------- |
| `.ts`  | 80 条       | 444 条      |
| `.tsx` | 109 条      | 491 条      |
| `.vue` | 110 条      | 572 条      |

按 `react`、`vue` 都开启、不开 `tailwind` 统计。

### 和 @eslint-react 重复的规则 {#eslint-react}

oxlint 的 react 规则里有 11 条和 @eslint-react 的 13 条规则查的是同一个问题，只是名字不同，比如 `react/jsx-key` 和 `@eslint-react/no-missing-key`。oxlint 执行它们时，ESLint 关掉 @eslint-react 的那条，报错里看到的是 oxlint 的规则名，级别都是 error（@eslint-react 里有几条原本是 warn）。

对应关系是逐条核对过的，写在共享包的 `src/rule-identity.ts`（`ESLINT_REACT_EQUIVALENTS`）。在 `.oxlintrc.json` 里把某条 react 规则交还给 ESLint，或者 [不使用 oxlint](#without-oxlint) 时，@eslint-react 的那条照常执行。

::: info 为什么不让 oxlint 多跑一些
给 oxlint 的这份配置是手写的，只声明「开启 correctness 一类」。oxlint 跑得少一些，换来的是调规则基本只改 `eslint.config.ts` 一处，不用操心两个工具怎么对齐。Vue 官方的 create-vue 模板也是这个做法。详见 [架构决策：Lint](/design/decisions/lint)。
:::

## 调整分工 {#adjust}

在 `eslint.config.ts` 里改一条由 oxlint 执行的规则**不会生效**：ESLint 最后会把 oxlint 负责的规则统一关掉。这类规则在 `.oxlintrc.json` 里改，加一项 `rules`：

```json
{
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  // env、ignorePatterns 保持不变
  "rules": {
    // 让 oxlint 多跑一条规则：ESLint 自动关掉它
    "eqeqeq": "error",
    // 交还给 ESLint：oxlint 不跑，ESLint 按 eslint.config.ts 里的设置执行
    "no-self-assign": "off"
  }
}
```

- **让 oxlint 多跑一些规则**：lint 的时间主要花在 ESLint 上，觉得慢时可以这样做。规则的选项要写成和 ESLint 配置一样，否则实际执行的是 oxlint 这边的选项
- **交还给 ESLint**：想用 `eslint.config.ts` 里的选项，或 oxlint 的实现有误报时，设为 `"off"`。typescript、react、vue 的规则例外：设为 `"off"` 后两个工具都不再执行，见下面的折叠块

一条规则由谁执行，查法见 [定制 ESLint 规则](./customize#who)。

::: details typescript、react、vue 的规则设为 off 时不一样
共享包是按文件类型在 `overrides` 里开启这三个插件的规则的。把其中一条设为 `"off"` 时：

- ESLint 不会接手，两个工具都不再执行这条规则
- react、vue 的规则，以及 `@typescript-eslint/consistent-type-imports`，写在顶层的 `rules` 里不起作用，要写进 `overrides` 并带上 `plugins`。其余 typescript 的规则写在顶层也能关掉
- `files` 只能用花括号写法（`**/*.{ts,tsx}`），不能用 extglob（`?([cm])ts`）：oxlint 不支持，会静默忽略
- `files` 和 `ignorePatterns` 里的路径相对 `.oxlintrc.json` 所在的目录，ESLint 也从这个目录匹配。monorepo 里 `.oxlintrc.json` 放在根目录时，从根目录写起，如 `apps/web/src/legacy/**`

```json
{
  // extends、env、ignorePatterns 保持不变
  "overrides": [
    { "files": ["src/**/*.tsx"], "plugins": ["react"], "rules": { "react/jsx-key": "off" } }
  ]
}
```

:::

### 不使用 oxlint {#without-oxlint}

```ts
defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true, oxlint: false })
```

所有规则都由 ESLint 执行，也不需要 `.oxlintrc.json`。另外还有两处要改：

- `lint`、`lint:fix` 脚本里 `&&` 前面的 oxlint 命令去掉
- 用了 Git hooks 的项目，在 `lefthook.yml` 的 `pre-commit` 下加 `exclude_tags: [oxlint]`，否则提交时仍然会跑 oxlint。写法见 [关闭规则](/guide/git-hooks/configuration#disable)

::: details oxlint 的配置文件不叫 .oxlintrc.json
`oxlint` 选项写它的路径（相对 `tsconfigRootDir`），如 `oxlint: '../../config/oxlint.json'`。不写时，ESLint 从 `tsconfigRootDir` 逐级向上找最近的 `.oxlintrc.json`，和 oxlint 自己找配置的方式一样。

配置文件不在 `tsconfigRootDir` 或它的上层目录时（如上面的 `config/` 和项目是兄弟目录），`overrides` 的 `files` 和 `ignorePatterns` 只能写 `**/` 开头的 glob，否则 ESLint 启动时报错：ESLint 没法从兄弟目录匹配路径，两个工具会命中不同的文件。
:::

## 分工带来的几处行为 {#behaviors}

| 行为                                                                                                             | 怎么办                                                                      |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 关掉 oxlint 规则的注释，过期了不会报                                                                             | 改代码时顺手删掉，见 [下文](#directives)                                    |
| oxlint 不读 `eslint.config.ts`，不知道你开没开 `react` / `vue`。Vue 项目里只要有 `.tsx`，它的 React 规则就会检查 | 有误报时在 `.oxlintrc.json` 的 `overrides` 里关掉，写法见上面的折叠块       |
| oxlint 会多出几条 ESLint 配置里没有的规则，如 `oxc/*`                                                            | 一般是有用的；有误报时在 `.oxlintrc.json` 的 `rules` 里设为 `"off"`         |
| `.oxlintrc.json` 的 `ignorePatterns` 两个工具都会忽略，`defineConfig` 的 `ignores` 只有 ESLint 忽略              | 两个工具都不该检查的写进 `ignorePatterns`，只让 ESLint 跳过的写进 `ignores` |

### 关掉 oxlint 规则的注释 {#directives}

关掉 oxlint 执行的规则，也写 `eslint-disable`（写法见 [处理 ESLint 报错](./fixing#disable)）。和 ESLint 执行的规则只有一处不同：

| 注释关掉的规则    | 注释用上了 | 注释没用上（过期了）        |
| ----------------- | ---------- | --------------------------- |
| ESLint 执行的规则 | 不报       | 报错，`lint:fix` 能自动删掉 |
| oxlint 执行的规则 | 不报       | **不报**                    |

::: details 为什么过期了不报
这条规则在 ESLint 里是关掉的，ESLint 看不到它的报错，会把注释当成没用上而报错。所以共享包在 ESLint 输出结果前，去掉了这类报错里点名 oxlint 规则的部分。oxlint 自己的检查（`--report-unused-disable-directives`）帮不上忙：它不知道 ESLint 的报错，会反过来把关掉 ESLint 规则的注释全报成没用上。

一条注释同时点名两类规则、又都没用上时，只报 ESLint 规则那部分，也不提供自动修复，免得把 oxlint 规则一起删掉。
:::
