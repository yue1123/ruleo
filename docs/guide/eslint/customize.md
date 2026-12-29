# 定制 ESLint 规则

规则都改在项目的 `eslint.config.ts` 里。`defineConfig` 的第一个参数是选项，后面追加普通的 ESLint 配置：

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig(
  { tsconfigRootDir: import.meta.dirname, vue: true },
  {
    rules: {
      'no-console': 'off',
      complexity: ['error', { max: 15 }],
    },
  },
)
```

`rules` 有类型提示：规则名能自动补全，选项写错时编辑器和 `pnpm typecheck` 会报错。改规则的原则见 [调整规则](../customize#principles)。

## 先确认规则由谁执行 {#who}

::: warning 由 oxlint 执行的规则，在 eslint.config.ts 里改不会生效
这类规则要到 `.oxlintrc.json` 里改，见 [与 oxlint 分工](./oxlint#adjust)。
:::

规则名带括号的报错（如 `eslint(no-self-assign)`）来自 oxlint。也可以到 [Lint 规则](/reference/eslint/rules) 页搜规则名，上面写着由谁执行。

## 选项 {#options}

| 选项                      | 默认值  | 说明                                                                                                                             |
| ------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `tsconfigRootDir`         | 必填    | 固定写 `import.meta.dirname`                                                                                                     |
| `vue`                     | `false` | 对 `.vue` 开启 Vue 规则                                                                                                          |
| `react`                   | `false` | 对 `.jsx` / `.tsx` 开启 React 规则                                                                                               |
| `tailwind`                | 不开启  | 传 `{ entryPoint }` 开启 [类名检查](../tailwind#lint)                                                                            |
| `tanstackQuery`           | `false` | 开启 [TanStack Query 的用法检查](/reference/eslint/ruleset#tanstack-query)                                                       |
| `ignores`                 | `[]`    | `.gitignore` 以外还要忽略的 glob，见 [忽略一些文件](#ignores)                                                                    |
| `requireImportExtensions` | `[]`    | 由 Node 直接运行的其他文件（glob），要求相对导入写明后缀，见 [规则集：按文件类型调整](/reference/eslint/ruleset#node-extensions) |
| `oxlint`                  | `true`  | 传 `false` 时 [不使用 oxlint](./oxlint#without-oxlint)                                                                           |

## 只对一部分文件调整 {#files}

在追加的配置里加上 `files`：

```ts
{
  files: ['src/legacy/**'],
  rules: { '@typescript-eslint/no-explicit-any': 'off' },
}
```

共享包已经按文件类型放宽了一些规则，比如配置文件允许 `export default`。动手前先看 [按文件类型调整](/reference/eslint/ruleset#file-types)。

::: details 改 vitest 的规则时报 could not find plugin "vitest"
`vitest/*` 的规则只对测试文件注册（开了 `react: true` 的项目里，`react-hooks/*`、`@eslint-react/*` 同理，只对 `.jsx` / `.tsx` 注册）。改它们的级别或选项时不带 `files`，ESLint 会直接报错：

```
A configuration object specifies rule "vitest/no-disabled-tests", but could not find plugin "vitest".
```

带上 `files: ['**/*.test.ts']` 就可以了。只是关掉（`'off'`）不受影响。
:::

::: details 加别的插件
和普通的 ESLint 配置一样，在追加的配置里注册插件、写规则。共享包没带的插件，规则没有类型提示，但照常能写。

```ts
{
  plugins: { regexp: pluginRegexp }, // import pluginRegexp from 'eslint-plugin-regexp'
  rules: { 'regexp/no-unused-capturing-group': 'error' },
}
```

:::

## 忽略一些文件 {#ignores}

`.gitignore` 忽略的文件，两个工具都不检查，不用再写一遍。要提交、但不想让 ESLint 检查的文件，在选项里加一项 `ignores`：

```ts
defineConfig({
  tsconfigRootDir: import.meta.dirname,
  vue: true,
  ignores: ['src/generated/**'],
})
```

`node_modules`、`dist`、`coverage`，以及放 worktree 的 `.claude/worktrees` 和 `.worktrees` 等，不管 `.gitignore` 里有没有写都默认忽略。`ignores` 只对 ESLint 生效；两个工具都要忽略的，写进 `.oxlintrc.json` 的 `ignorePatterns` 就够了，ESLint 启动时会读到它。

::: details git 忽略了，但想让 ESLint 检查
在 `ignores` 里用 `!` 放行，默认忽略的 `dist` 等也能放行：

```ts
defineConfig({
  tsconfigRootDir: import.meta.dirname,
  ignores: ['!src/generated'],
})
```

oxlint 不读 `ignores`，仍会跳过这些文件，由它执行的规则在这里不检查。

`.gitignore` 自己的 `!` 也照常生效，但只能放行它自己忽略的，放行不了 `dist` 等默认忽略的。
:::

::: details 读哪几个 .gitignore
从仓库根目录到 `tsconfigRootDir`，每层的都读，离得近的优先，和 git 一致，monorepo 里的子包也会用上根目录的那份。`tsconfigRootDir` 下面子目录里的 `.gitignore`、`.git/info/exclude` 和全局的 gitignore 不读。项目不在 git 仓库里时，只读 `tsconfigRootDir` 里的。
:::

## 确认改动生效 {#check}

```sh
pnpm exec eslint --print-config src/main.ts   # 输出这个文件生效的完整 ESLint 配置（JSON）
```

读法见 [查一条规则在某个文件上的设置](./fixing#inspect)。

::: tip AI agent 改这两份配置要人确认
agent 的提交改了 `eslint.config.*` 或 `.oxlintrc.json` 时，Git hooks 会拦下来，见 [与 AI agent 协作](/guide/git-hooks/ai-agents#risky-paths)。
:::
