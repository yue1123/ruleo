# 处理 lint 报错

接入之后，lint 会在四个地方运行。大部分问题能自动修复，剩下的按报错改代码。

| 在哪里                              | 做什么                           | 会改文件吗 |
| ----------------------------------- | -------------------------------- | ---------- |
| 编辑器                              | 写代码时标出问题，保存时自动修复 | 会         |
| `pnpm lint:fix`                     | 修复能自动修的问题，报出剩下的   | 会         |
| `git commit`（接入了 Git hooks 时） | 只检查暂存的文件，修复后重新暂存 | 会         |
| `pnpm lint`、`pnpm verify`、CI      | 只检查，有问题就失败             | 不会       |

所以碰到 lint 报错时，先跑一次 `pnpm lint:fix`，再看剩下什么。提交时的行为见 [Git hooks：日常使用](/git-hooks/daily-use)。

## 读懂报错 {#read-output}

`pnpm lint` 先跑 oxlint，再跑 ESLint，两者的输出格式不同：

```
src/demo.ts:3:7: error eslint(no-self-assign): this expression is assigned to itself
```

```
  1:1   error  使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）  no-restricted-syntax
  4:12  error  Expected '===' and instead saw '=='                                eqeqeq
```

上面是 oxlint，规则名写在括号里，括号前是插件名；下面是 ESLint，规则名在每行末尾。oxlint 的插件名和 ESLint 的写法有几处不同，查文档或写注释时用 ESLint 的写法：

| oxlint 里的写法          | ESLint 里的写法              |
| ------------------------ | ---------------------------- |
| `eslint(no-self-assign)` | `no-self-assign`             |
| `typescript(xxx)`        | `@typescript-eslint/xxx`     |
| `react(rules-of-hooks)`  | `react-hooks/rules-of-hooks` |
| `unicorn(xxx)` 等其他    | `unicorn/xxx`，前缀相同      |

::: tip oxlint 报错时 ESLint 不运行
`lint` 脚本是 `oxlint && eslint`，oxlint 一失败就停下。所以可能修完 oxlint 的问题重新跑，又冒出 ESLint 的问题。
:::

### error 和 warning

两种级别在 `pnpm lint` 里**都算失败**。区别只在编辑器里：warning 是黄色波浪线，通常是写代码过程中的中间状态（还没用上的 import、还没写完的 JSDoc），不需要立刻处理；提交前跑一次 `lint:fix` 多数就没了。

## 常见的几种报错 {#common}

| 规则                                                    | 通常的原因                         | 怎么处理                             |
| ------------------------------------------------------- | ---------------------------------- | ------------------------------------ |
| `perfectionist/sort-imports` 等排序规则                 | import / export 顺序不对           | `lint:fix` 自动修复                  |
| `@typescript-eslint/consistent-type-imports`            | 只当类型用的导入没写 `import type` | `lint:fix` 自动修复                  |
| `unused-imports/no-unused-imports`                      | 有用不到的 import                  | `lint:fix` 自动删除                  |
| `no-restricted-syntax`（提示「使用命名导出」）          | 用了 `export default`              | 改成命名导出；配置文件和 `.vue` 除外 |
| `@typescript-eslint/naming-convention`                  | 名字不符合命名规范                 | 按提示改名                           |
| `@typescript-eslint/no-explicit-any`                    | 用了 `any`                         | 写出具体类型，或用 `unknown` 再收窄  |
| `vitest/no-focused-tests`、`vitest/no-disabled-tests`   | 测试里留了 `.only` 或 `.skip`      | 删掉；失败的测试要修好，不要跳过     |
| `@eslint-community/eslint-comments/require-description` | `eslint-disable` 没写原因          | 见下文 [压掉一条规则](#disable)      |

每条规则做什么、为什么这样要求，在 [Lint 规则](/rules/) 页搜规则名就能看到。项目约定类的规则还带有正反例，对照着改最快。

## 确实需要压掉一条规则 {#disable}

规则偶尔会不适用于某一行代码。这时可以用注释关掉它，但要写成下面这样：

```ts
// eslint-disable-next-line unicorn/no-null -- naming-convention 规定用 null 表示「不检查格式」
format: null,
```

- **点名规则**：不点名的 `eslint-disable` 会关掉所有规则，不允许
- **写明原因**：`--` 后面写为什么，review 时才看得出是不是在绕过检查
- **用完就删**：代码改了、这一行不再违反规则时，留下的注释本身会报错（`Unused eslint-disable directive`）
- **只写 `eslint-disable`**：压掉 oxlint 执行的规则也这样写，oxlint 认这种写法。不要写 `oxlint-disable`，否则不会被检查是否写了原因

同样的要求也适用于其他「压掉检查」的写法：

| 写法                                   | 要求                             |
| -------------------------------------- | -------------------------------- |
| `// @ts-ignore`                        | 必须写原因；`@ts-nocheck` 不允许 |
| 测试里的 `.skip`、`xit`、`xdescribe`   | 不允许                           |
| `/* v8 ignore */` 等覆盖率 ignore 注释 | 不允许                           |

::: tip 压掉由 oxlint 执行的规则时
「用完就删」只对 ESLint 执行的规则有效：压掉 oxlint 执行的规则的注释，过期了不会报出来，改代码时留意顺手删掉。原因见 [与 oxlint 分工](./oxlint#directives)。
:::

如果觉得规则本身不合理，与其到处写注释，不如去改规则：见 [定制规则](./customize)。

## 查一条规则在某个文件上的设置 {#inspect}

同一条规则在不同类型的文件上设置可能不同（比如测试文件允许更深的回调嵌套，配置文件允许 `export default`）。想确认某个文件实际生效的设置：

```sh
pnpm exec eslint --print-config src/App.tsx    # 输出这个文件生效的完整 ESLint 配置（JSON）
```

oxlint 执行的规则在这里显示为 `off`。按文件类型看全部规则由谁执行、级别和选项，用 [Lint 规则](/rules/) 页更方便。

想在浏览器里看配置是怎么一层层叠起来的，用 ESLint 官方的 config inspector：

```sh
pnpm dlx @eslint/config-inspector
```
