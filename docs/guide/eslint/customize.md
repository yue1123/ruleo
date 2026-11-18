# 定制 ESLint 规则

默认规则不改也能用。需要调整时，都写在包里的 `eslint.config.ts`：

```ts
defineConfig(选项, ...你自己的配置)
```

第一个参数是选项，后面的参数是普通的 ESLint flat config。你的配置排在本包的规则之后，所以能覆盖它们（叠加顺序见 [规则集的构成](/reference/eslint/ruleset#compose)）。

| 选项              | 默认值 | 说明                                                                      |
| ----------------- | ------ | ------------------------------------------------------------------------- |
| `tsconfigRootDir` | 必填   | 传 `import.meta.dirname`                                                  |
| `react`           | false  | 对 `.jsx` / `.tsx` 开启 React 规则                                        |
| `vue`             | false  | 对 `.vue` 开启 Vue 规则                                                   |
| `ignores`         | `[]`   | ESLint 额外忽略的 glob。`node_modules`、`dist`、`coverage` 等已经默认忽略 |
| `oxlint`          | true   | 和 oxlint 怎么分工，见 [与 oxlint 分工](./oxlint#adjust)                  |

下面按常见的需求列出写法。

## 改一条规则的级别或选项 {#rules}

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig(
  { tsconfigRootDir: import.meta.dirname, react: true },
  {
    rules: {
      'no-console': 'off',
      complexity: ['error', { max: 15 }],
    },
  },
)
```

`rules` 有类型提示：本包带的插件里的规则名能自动补全，选项写错时编辑器和 `tsc` 会直接报错。

::: warning 先确认这条规则由谁执行
由 oxlint 执行的规则在这里改**不会生效**，要到 `.oxlintrc.json` 里改，见 [与 oxlint 分工：调整分工](./oxlint#adjust)。在 [Lint 规则](/reference/eslint/rules) 页可以查到每条规则的执行者。
:::

## 只对一部分文件放宽 {#files}

加上 `files`：

```ts
{
  files: ['src/legacy/**'],
  rules: { '@typescript-eslint/no-explicit-any': 'off' },
}
```

本包已经按文件类型放宽了一些规则（比如配置文件允许 `export default`，测试允许更深的回调嵌套），先看看 [按文件类型调整](/reference/eslint/ruleset#file-types) 里是不是已经有了。

## 忽略一些文件 {#ignores}

```ts
defineConfig({ tsconfigRootDir: import.meta.dirname, ignores: ['src/generated/**'] })
```

这只对 ESLint 生效。oxlint 也要忽略的话，在 `.oxlintrc.json` 的 `ignorePatterns` 里再写一遍。

## 加别的插件 {#plugins}

和普通的 flat config 一样，在后面的参数里注册插件、写规则：

```ts
import pluginRegexp from 'eslint-plugin-regexp'

export default defineConfig(
  { tsconfigRootDir: import.meta.dirname },
  {
    plugins: { regexp: pluginRegexp },
    rules: { 'regexp/no-unused-capturing-group': 'error' },
  },
)
```

本包没带的插件，规则没有类型提示，但照常能写。

## 确认改动生效 {#check}

```sh
pnpm exec eslint --print-config src/某个文件.ts
```

看这个文件上的规则是不是你想要的设置。oxlint 执行的规则在这里显示为 `off`，是正常的。
