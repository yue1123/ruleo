# 调整规则

默认的规则不改也能用。需要调整时，改动都写在项目里那份薄配置上：共享包里的规则不动，你写的排在后面，覆盖它们。

## 一个例子 {#example}

`vue/require-prop-comment` 要求每个 prop 都写注释：

```
src/components/Greeting.vue
  2:15  warning  The "name" property should have a JSDoc comment  vue/require-prop-comment
```

项目不想要这条规则时，在 `eslint.config.ts` 里加一行关掉它：

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig(
  { tsconfigRootDir: import.meta.dirname, vue: true },
  { rules: { 'vue/require-prop-comment': 'off' } }, // [!code ++]
)
```

其他规则不受影响。以后升级 `@ruleo/eslint-config`，规则的改进照样能拿到。

## 每个工具怎么改 {#tools}

其他工具也一样，在各自的配置文件里改，用的是这个工具原生的写法：

::: code-group

```ts [Stylelint]
// stylelint.config.ts：字段和 stylelint 原生配置相同，关闭规则写 null
export default defineConfig({
  // eslint-disable-next-line unicorn/no-null -- Stylelint 用 null 关闭规则
  rules: { 'order/properties-order': null },
})
```

```ts [依赖检查]
// .dependency-cruiser.ts：按规则名关闭、改级别或加例外
export default defineConfig({
  framework: 'vue',
  rules: { 'no-unused-files': 'off' },
})
```

```ts [Vite]
// vite.config.ts：直接写 Vite / Vitest 原生的字段，你写的优先
export default defineConfig({
  plugins: [vue(), conventions(), testing()],
  server: { port: 3000 },
})
```

```yaml [Git hooks]
# lefthook.yml：按规则名关闭
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml

pre-commit:
  exclude_tags: [lockfile]
```

```json [TypeScript]
// tsconfig.json：在 compilerOptions 里覆盖预设的选项
{
  "extends": "@ruleo/ts-config/vue-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"],
    "noUnusedParameters": false // [!code ++]
  },
  "include": ["src", "src/**/*.vue"]
}
```

:::

每个工具完整的写法：

| 工具       | 详细说明                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------- |
| ESLint     | [定制 ESLint 规则](./eslint/customize)。由 oxlint 执行的规则要在 `.oxlintrc.json` 里改         |
| Stylelint  | [定制 Stylelint 规则](./stylelint/customize)                                                   |
| 依赖检查   | [定制依赖检查规则](./depcheck/customize)                                                       |
| Vite       | [conventions() 选项](/reference/vite/conventions)、[testing() 默认值](/reference/vite/testing) |
| Git hooks  | [配置与定制](./git-hooks/configuration)                                                        |
| TypeScript | [tsconfig 预设](/reference/typescript)                                                         |

::: info 为什么每个包的写法不一样
每个包都沿用它背后那个工具的原生写法，没有统一成一套新的 API。比如关闭规则，ESLint 写 `'off'`，Stylelint 写 `null`。这样工具的官方文档照样适用，不用另学一套。详见 [设计总览](/design/#single-source)。
:::

## 两条原则 {#principles}

### 调一条规则，不要关掉整个工具 {#no-switches}

`create-ruleo` 创建项目时没有「不要 ESLint」「不要 Stylelint」这类开关，用哪些工具由模板决定。嫌某条规则太严，就调这一条。

::: info 为什么不给开关
共享规范的意义在于所有项目都一样。只要创建时能关掉某个工具，就会有项目为了先跑起来而关掉，之后很少有人再补上。详见 [架构决策：创建项目](/design/decisions/create)。
:::

### 改动留在配置文件里 {#in-config}

规则不适合项目时改配置，不要在代码里到处写 `eslint-disable`。配置里的改动只有几行，review 时看得到，也知道为什么改。

依赖检查更严格：它没有行内注释可以关规则，例外只能写在配置里。

## agent 改这些配置要人确认 {#risky-paths}

被检查拦住时，AI agent 有时会走捷径，直接放宽规则。所以 agent 的提交里改了 lint 配置、tsconfig 这类关键配置时，Git hooks 会拦下来，等人看过再放行。见 [与 AI agent 协作](./git-hooks/ai-agents#risky-paths)。

## 下一步 {#next}

- [编辑器设置](./editor)：写代码时就能看到问题
- 某个工具的细节：从侧边栏的「工具」里找，比如 [ESLint](./eslint/)
