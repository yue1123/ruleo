# ESLint 常见问题

按症状查。报错怎么读、怎么改，见 [处理 ESLint 报错](./fixing)。

## 在 eslint.config.ts 里改了规则，没生效 {#not-applied}

- 规则由 oxlint 执行（[怎么看](./customize#who)）：要到 `.oxlintrc.json` 里改，见 [与 oxlint 分工](./oxlint#adjust)
- 规则由 ESLint 执行：用 `pnpm exec eslint --print-config <文件>` 看实际的设置，可能被后面的配置覆盖了，或者 `files` 没匹配到这个文件

## `.vue` 文件报语法错误或 Parsing error {#vue-parsing-error}

`<script>` 用了类型语法却没写 `lang="ts"`，加上就好了。两个工具报的不一样：

- `pnpm lint`、提交时：oxlint 报没有规则名的语法错误，如 `Expected a semicolon or an implicit semicolon after a statement, but found none`
- 编辑器、单独运行 `eslint`：ESLint 报 `Parsing error`，如 `Parsing error: Unexpected token :`

## 编辑器报 `No tsconfigRootDir was set` {#tsconfig-root-dir}

某个包的 `eslint.config.ts` 没传 `tsconfigRootDir: import.meta.dirname`，补上就好。这个错只在编辑器里出现，命令行里复现不了。

::: details 为什么只在编辑器里出现
完整的报错是 `No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present`。编辑器的 ESLint 扩展在同一个进程里加载多个包的配置，typescript-eslint 推断出多个候选目录，不知道用哪个；命令行每个包单独一个进程。这也是 `tsconfigRootDir` 设为必填的原因。
:::

## 报「向上没有找到 .oxlintrc.json」 {#no-oxlintrc}

ESLint 靠这个文件知道哪些规则已经由 oxlint 执行。在项目根目录创建它，内容见 [接入 ESLint](./setup#oxlint)；不用 oxlint 的话见 [不使用 oxlint](./oxlint#without-oxlint)。

## 报 `The 'jiti' library is required` {#jiti}

ESLint 靠 `jiti` 加载 `eslint.config.ts`：`pnpm add -D jiti`。或者把配置文件改成 `eslint.config.mjs`。

## 还有几种情况 {#more}

| 症状                                  | 看哪里                                        |
| ------------------------------------- | --------------------------------------------- |
| 关掉规则的注释过期了，却没有报错      | [关掉 oxlint 规则的注释](./oxlint#directives) |
| Vue 项目里的 `.tsx` 被 React 规则检查 | [分工带来的几处行为](./oxlint#behaviors)      |
| 多出 `oxc/*` 这类没见过的规则         | [分工带来的几处行为](./oxlint#behaviors)      |
| 修完一批报错，重新跑又冒出一批        | [读懂报错](./fixing#read-output)              |
| 编辑器里看到的和命令行不一样          | [编辑器设置](../editor#mismatch)              |
