# 处理 ESLint 报错

碰到 lint 报错，先跑一次 `pnpm lint:fix`，大部分问题会直接修好。这一页讲剩下的怎么读、怎么改。

## 读懂报错 {#read-output}

`pnpm lint` 先跑 oxlint，再跑 ESLint，两个工具的输出不一样。用同一个文件 `src/demo.ts` 做例子：

```ts
export default function demo(value: number) {
  let x = value
  x = x
  return x == 1
}
```

oxlint 的规则名在第一行的括号里，括号前是插件名；`3:7` 是第 3 行第 7 列；`help:` 一行是修改建议：

```
  × eslint(no-self-assign): this expression is assigned to itself
   ╭─[src/demo.ts:3:7]
 2 │   let x = value
 3 │   x = x
   ·       ─
 4 │   return x == 1
   ╰────
  help: Remove the self-assignment or assign to a different variable.
```

::: details AI agent 看到的 oxlint 输出
AI agent（如 Claude Code）运行时，oxlint 会换成一行一条的紧凑格式，内容相同：

```
src/demo.ts:3:7: error eslint(no-self-assign): this expression is assigned to itself help: Remove the self-assignment or assign to a different variable.
```

:::

ESLint 每行一条，开头是 `行:列`，规则名在行尾：

```
<项目>/src/demo.ts
  1:1   error  使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）  no-restricted-syntax
  4:12  error  Expected '===' and instead saw '=='        eqeqeq
```

拿到规则名，到 [Lint 规则](/reference/eslint/rules) 页搜，能看到它查什么，项目约定类的规则还带正反例。那一页和 `eslint-disable` 注释都用 ESLint 的写法，oxlint 的规则名要换一下：

| oxlint 的输出                         | ESLint 的写法                                |
| ------------------------------------- | -------------------------------------------- |
| `eslint(no-self-assign)`              | `no-self-assign`                             |
| `typescript(consistent-type-imports)` | `@typescript-eslint/consistent-type-imports` |
| `unicorn(xxx)`、`vue(xxx)` 等其他     | `unicorn/xxx`、`vue/xxx`，前缀相同           |

::: details React 项目
`react(set-state-in-effect)` 这类来自 react-hooks 插件的规则是 `react-hooks/xxx`，其余 `react(xxx)` 是 `react/xxx`。
:::

oxlint 报错时 ESLint 不会运行（`lint` 脚本是 `oxlint && eslint`），所以修完一批重新跑，可能又冒出一批。warning 和 error 一样会让 `pnpm lint` 和提交失败。

## 常见的几种报错 {#common}

import 的顺序、没写 `import type`、没用到的 import、`.vue` 里块的顺序，`lint:fix` 都会直接修好。下面这些要手动改：

| 规则                                                    | 怎么改                                                                       |
| ------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `no-restricted-syntax`（提示「使用命名导出」）          | `export default` 改成命名导出；配置文件和 `.vue` 除外                        |
| `@typescript-eslint/naming-convention`                  | 按提示改名；属性名可以照后端写成 `snake_case`，变量名不行                    |
| `@typescript-eslint/no-explicit-any`                    | `any` 换成具体类型，或用 `unknown` 再收窄                                    |
| `no-console`                                            | 删掉 `console.log`                                                           |
| `no-empty`                                              | 空的 `catch {}` 里处理错误；确实可以忽略的，写一行注释说明原因               |
| `unicorn/no-null`                                       | `null` 改用 `undefined`，如 `ref<HTMLElement>()`；测试和 `src/mocks/` 里不查 |
| `vitest/no-focused-tests`、`vitest/no-disabled-tests`   | 删掉测试里的 `.only`、`.skip`；失败的测试要修好                              |
| `@eslint-community/eslint-comments/require-description` | 给 `eslint-disable` 补上原因，见 [下文](#disable)                            |
| `vue/block-lang`                                        | `<script>` 加上 `lang="ts"`；`<style>` 用 scss                               |
| `vue/require-v-for-key`                                 | 给 `v-for` 加上 `:key`                                                       |
| `vue/define-props-declaration`                          | 改成类型写法 `defineProps<{ title: string }>()`                              |
| `vue/require-prop-comment`                              | 在 prop 上面写一行 `/** 说明 */`                                             |
| `vuejs-accessibility/alt-text`                          | `<img>` 写 `alt`：有内容的写说明，纯装饰的写 `alt=""`                        |
| `vuejs-accessibility/click-events-have-key-events`      | 可点击的 `<div>`、`<span>` 换成 `<button>` 或 `<a>`                          |
| `vuejs-accessibility/form-control-has-label`            | 用 `<label>` 包住输入框，或写 `aria-label`                                   |

`.vue` 文件报的是没有规则名的语法错误时，见 [ESLint 常见问题](./faq#vue-parsing-error)。

## 确实需要关掉一条规则 {#disable}

规则确实不适用于某一行时，比如接口要求用 `null`，用注释关掉它：

```ts
// eslint-disable-next-line unicorn/no-null -- 接口约定用 null 表示「未填写」
const payload = { nickname: null }
```

- **点名规则**：不点名的 `eslint-disable` 会关掉所有规则，不允许
- **写明原因**：写在 `--` 后面，review 时看得出为什么关
- **用完就删**：这一行不再违规后，注释就过期了，会报错（`Unused eslint-disable directive`）。oxlint 执行的规则例外，过期了不报，见 [与 oxlint 分工](./oxlint#directives)
- **只写 `eslint-disable`**：oxlint 执行的规则也这样关，写 `oxlint-disable` 会报错

`@ts-ignore`、`@ts-expect-error` 同样要写原因。`@ts-nocheck`、`.skip` 这类不允许的写法见 [收紧绕过检查的写法](/reference/eslint/ruleset#no-bypass)。

到处都要写注释，说明规则本身不适合项目，这时去 [定制 ESLint 规则](./customize)。

## 查一条规则在某个文件上的设置 {#inspect}

同一条规则在不同类型的文件上设置可能不同，比如配置文件允许 `export default`。看某个文件实际生效的设置：

```sh
pnpm exec eslint --print-config src/App.vue   # 输出这个文件生效的完整 ESLint 配置（JSON）
```

oxlint 执行的规则在这里显示为关闭（`0`），是正常的。按文件类型看每条规则由谁执行、级别和选项，[Lint 规则](/reference/eslint/rules) 页更方便。

::: details 在浏览器里看配置怎么一层层叠起来
运行 `pnpm dlx @eslint/config-inspector`。
:::
