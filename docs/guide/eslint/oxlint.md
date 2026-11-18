# 与 oxlint 分工

lint 由 oxlint 和 ESLint 两个工具完成。这篇讲它们怎么分工、怎么调整分工，以及分工带来的几处需要知道的行为。

## 为什么用两个工具 {#why}

|        | 优点                 | 缺点                                                                    |
| ------ | -------------------- | ----------------------------------------------------------------------- |
| ESLint | 插件全，规则写法灵活 | 慢                                                                      |
| oxlint | Rust 写成，很快      | 不支持一部分插件（perfectionist 排序、`@eslint-react`、Vue 模板规则等） |

只用一个都不理想，所以两个都用，但地位不同：

- **ESLint 配置是唯一的规则来源**：级别、选项、按文件类型的放宽都只写在 ESLint 配置里
- **oxlint 只负责提速**：它先跑一批最常见的规则，几乎不花时间就给出第一批反馈
- **每条规则只由一个工具执行**：同一条规则两个工具都跑，既浪费时间又会把同一个问题报两次

这样改一条规则只需要改一处，不用想着两个工具怎么对齐。曾经用脚本把 ESLint 配置生成为 oxlint 配置、让 oxlint 承担尽可能多的规则，后来放弃了，过程见 [架构决策：Lint](/design/decisions/lint#修订记录)。

## 怎么分的 {#how}

### oxlint 跑哪些规则

本包带了一份手写的 oxlint 配置（`oxlintrc.json`），使用方的 `.oxlintrc.json` 通过 `extends` 引用它。它只做一件事：开启 oxlint 各插件中 `correctness` 分类的规则。这一类是「几乎可以肯定写错了」的代码，比如自己赋值给自己、`if` 和 `else if` 写了相同的条件。

其中少数规则在 ESLint 配置里的级别、选项和 oxlint 默认的不一样，或者 ESLint 配置对某类文件关掉了它。这些在 oxlint 配置里设为 `"off"`，交给 ESLint 按自己的设置执行。

### ESLint 怎么知道哪些规则该关

```mermaid
flowchart LR
  dir[tsconfigRootDir] -->|逐级向上找| rc[最近的 .oxlintrc.json<br/>含 extends 进来的规则]
  rc -->|eslint-plugin-oxlint 读取| off[在 ESLint 里<br/>关掉同名规则]
```

ESLint 读的是 oxlint 实际使用的那份配置，所以你在 `.oxlintrc.json` 里增删规则，ESLint 会跟着变，不需要两边同步。

两个工具的规则名有几处不同（oxlint 的 `typescript/xxx` 在 ESLint 里叫 `@typescript-eslint/xxx`，`react/rules-of-hooks` 叫 `react-hooks/rules-of-hooks`），关规则时会换算成 ESLint 的名字。

### 各自跑多少条

| 文件   | oxlint | ESLint |
| ------ | ------ | ------ |
| `.ts`  | 80     | 441    |
| `.tsx` | 109    | 501    |
| `.vue` | 110    | 549    |

（开启 React、Vue 时。）oxlint 跑的条数不多，但都是最常见的错误。代价是大仓库里 ESLint 仍然是 lint 的主要耗时。

## 调整分工 {#adjust}

在 `eslint.config.ts` 里改一条由 oxlint 执行的规则**不会生效**：ESLint 最后会把 oxlint 负责的规则统一关掉，oxlint 也不读 ESLint 的配置。这类规则要在仓库根目录的 `.oxlintrc.json` 里改。

怎么知道一条规则是不是 oxlint 执行的：在 [Lint 规则](/reference/eslint/rules) 页查看执行者，或者看报错是不是出现在 oxlint 的输出里。

`.oxlintrc.json` 里写的规则会覆盖 `extends` 进来的设置：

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

在 `overrides` 里调整时注意两点：

- `files` 只能用花括号写法（`**/*.{ts,tsx}`），不能用 extglob（`?([cm])ts`）：oxlint 不支持，会静默忽略
- 关掉 typescript-eslint、react-hooks 的规则时要用 ESLint 一侧的名字（`@typescript-eslint/xxx`、`react-hooks/xxx`），否则 ESLint 不会接手这条规则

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

## 分工带来的几处行为 {#behaviors}

### oxlint 报错时 ESLint 不运行

`lint` 脚本是 `oxlint && eslint`，oxlint 一失败就停下，修完再跑可能又冒出 ESLint 的问题。读报错的方法见 [处理 lint 报错](./fixing#read-output)。

### 压掉 oxlint 规则的注释 {#directives}

oxlint 认 `eslint-disable` 注释，所以压掉 oxlint 执行的规则也写 `eslint-disable`。麻烦在 ESLint 一侧：这条规则在 ESLint 里是关掉的，ESLint 看不到它的报错，会把注释当成没用上，报 `Unused eslint-disable directive`。

本包的处理是：ESLint 输出结果前，去掉这类「未使用」报错中点名 oxlint 规则的部分。是不是 oxlint 规则按文件判断，和 ESLint 关掉规则用的是同一份 oxlint 配置。

| 注释压掉的规则    | 注释用上了 | 注释没用上（过期了）        |
| ----------------- | ---------- | --------------------------- |
| ESLint 执行的规则 | 不报       | 报错，`lint:fix` 能自动删掉 |
| oxlint 执行的规则 | 不报       | **不报**                    |

没用上的 oxlint 规则注释没人报，是因为 oxlint 自己的检查（`--report-unused-disable-directives`）帮不上忙：oxlint 不知道 ESLint 的报错，会反过来把压掉 ESLint 规则的注释全报成没用上。

一条注释同时点名两类规则、又都没用上时，只报 ESLint 规则那部分，也不提供自动修复，免得把 oxlint 规则一起删掉。

### oxlint 的配置是整个仓库共用的

oxlint 只读仓库根目录的一份配置，不认识各个包的 `react` / `vue` 开关。所以在 monorepo 里，oxlint 的 React 规则作用于所有 `.tsx`，Vue 规则作用于所有 `.vue`，不管这个包有没有开启。

不想让它检查某个目录时，在 `.oxlintrc.json` 的 `overrides` 里对这些文件关掉：

```json
{
  "overrides": [
    {
      "files": ["packages/legacy/**/*.tsx"],
      "rules": { "react-hooks/rules-of-hooks": "off" }
    }
  ]
}
```

### oxlint 会带来 ESLint 配置里没有的规则

`correctness` 分类会带进一些 ESLint 配置里没有的规则，比如 `oxc/*`。它们一般是有用的；有误报时在 `.oxlintrc.json` 里设为 `"off"`。

### 两边的忽略列表要分别写

oxlint 用 `.oxlintrc.json` 的 `ignorePatterns`，ESLint 用 `defineConfig` 的 `ignores` 选项。只写了一边时，另一个工具仍然会检查这些文件。
