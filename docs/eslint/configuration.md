# 配置与定制

默认规则不改也能用。需要调整时，ESLint 的部分写在包里的 `eslint.config.ts`，oxlint 的部分写在仓库根目录的 `.oxlintrc.json`。

## defineConfig 的参数 {#options}

```ts
defineConfig(options, ...你自己的配置)
```

第一个参数是选项：

| 选项              | 默认值 | 说明                                                                      |
| ----------------- | ------ | ------------------------------------------------------------------------- |
| `tsconfigRootDir` | 必填   | 传 `import.meta.dirname`                                                  |
| `react`           | false  | 对 `.jsx` / `.tsx` 开启 React 规则                                        |
| `vue`             | false  | 对 `.vue` 开启 Vue 规则                                                   |
| `ignores`         | `[]`   | ESLint 额外忽略的 glob。`node_modules`、`dist`、`coverage` 等已经默认忽略 |
| `oxlint`          | true   | 和 oxlint 分工的方式，见 [调整与 oxlint 的分工](#oxlint)                  |

后面的参数是普通的 ESLint flat config，排在本包的规则之后，所以能覆盖它们。

## 改规则 {#rules}

改级别、改选项、关掉一条规则，都写在后面的参数里：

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

`rules` 有类型提示：本包带的插件里的规则名能自动补全，选项写错时编辑器和 `tsc` 会直接报错。自己另加插件的规则也能写，只是没有类型提示。

### 只对一部分文件生效 {#files}

加上 `files`：

```ts
{
  files: ['src/legacy/**'],
  rules: { '@typescript-eslint/no-explicit-any': 'off' },
}
```

本包已经按文件类型放宽了一些规则（比如配置文件允许 `export default`，测试允许更深的回调嵌套），完整的列表见 [工作原理：按文件类型调整](./how-it-works#file-types)。

### 改的是 oxlint 执行的规则时 {#oxlint-rules}

在 `eslint.config.ts` 里改一条由 oxlint 执行的规则，**不会生效**：ESLint 最后会把 oxlint 负责的规则统一关掉，oxlint 也不读 ESLint 的配置。

怎么知道一条规则是不是 oxlint 执行的：在 [Lint 规则](/rules/) 页查看执行者，或者看报错是不是出现在 oxlint 的输出里。这类规则要到 `.oxlintrc.json` 里改，见下一节。

## 调整与 oxlint 的分工 {#oxlint}

`.oxlintrc.json` 里写的规则会覆盖 `extends` 进来的设置，ESLint 会按这份最终结果自动调整，不需要在两边同步：

```json
{
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  "rules": {
    // 让 oxlint 多跑一条规则：ESLint 自动关掉它
    "eqeqeq": "error",
    // 交还给 ESLint：oxlint 不跑，ESLint 按 eslint.config.ts 里的设置执行
    "no-self-assign": "off"
  }
}
```

- **让 oxlint 多跑一些规则**：觉得 ESLint 慢时可以这样做。规则的选项要写成和 ESLint 配置一样，否则实际执行的是 oxlint 这边的选项
- **交还给 ESLint**：想用 `eslint.config.ts` 里的选项、或 oxlint 的实现有误报时，在这里设为 `"off"`

`.oxlintrc.json` 支持 JSON 注释。

### oxlint 配置不叫 .oxlintrc.json 时

ESLint 默认从 `tsconfigRootDir` 逐级向上找最近的 `.oxlintrc.json`，和 oxlint 自己找配置的方式一样。配置文件叫别的名字时，用 `oxlint` 选项指定路径（相对 `tsconfigRootDir`）：

```ts
defineConfig({ tsconfigRootDir: import.meta.dirname, oxlint: '../../config/oxlint.json' })
```

### 不使用 oxlint {#without-oxlint}

```ts
defineConfig({ tsconfigRootDir: import.meta.dirname, oxlint: false })
```

所有规则都由 ESLint 执行，也不需要 `.oxlintrc.json`。同时把 `lint` 脚本里的 `oxlint ... &&` 去掉。

## 忽略文件 {#ignores}

两个工具各有自己的忽略列表，要分别写：

| 工具   | 写在哪里                             |
| ------ | ------------------------------------ |
| oxlint | `.oxlintrc.json` 的 `ignorePatterns` |
| ESLint | `defineConfig` 的 `ignores` 选项     |

只写了一边时，另一个工具仍然会检查这些文件。

## 改完配置后确认 {#check}

```sh
pnpm exec eslint --print-config src/某个文件.ts
```

看这个文件上的规则是不是你想要的设置。oxlint 执行的规则在这里显示为 `off`，是正常的。
