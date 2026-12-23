# 定制依赖检查规则

默认的规则不改也能用。需要调整时，都改在 `.dependency-cruiser.ts` 的 `defineConfig()` 里。各工具通用的原则见 [调整规则](../customize#principles)。

## 给规则加例外 {#exclude}

要放过个别文件或包，把规则写成对象，用 `exclude` 加例外：

```ts
export default defineConfig({
  framework: 'vue',
  rules: {
    // src/modules/ 下的文件经 import.meta.glob 加载，查不到引用
    'no-unused-files': { exclude: { to: ['^src/modules/'] } },
    // src/debug/ 只在开发时加载，可以用 devDependencies 里的调试工具
    'not-to-dev-dep': { exclude: { from: ['^src/debug/'] } },
  },
})
```

例外加在哪一侧，对照报错里的箭头：

- `from`：箭头左边，写 `import` 的那个文件
- `to`：箭头右边，被引用的文件或包。`no-unused-files` 的报错只有一个文件名，例外写在 `to`

内置规则两侧都能加，例外是 `no-vue-in-logic-layers` / `no-jsx-in-logic-layers`：它们只看文件放在哪，只能写 `exclude.to`，写 `exclude.from` 会直接报错。`forbidden` 里追加的「被依赖次数」类规则用 `module` 写被依赖的一侧，`exclude.to` 加到 `module` 上。

例外是正则，匹配相对项目根目录的路径（如 `src/modules/order.ts`）或 import 里写的模块名（如 `#imports`）。用 `^` 锁定开头，点要转义（`'\\.vue$'`）。正则写错会直接报错。

::: details 更多例子：虚拟模块、请求封装在别的目录、个别历史文件

| 规则                      | 什么时候用               | 写法                                                                                        |
| ------------------------- | ------------------------ | ------------------------------------------------------------------------------------------- |
| `not-to-unresolvable`     | 其他构建插件的虚拟模块   | `exclude: { to: ['^#imports$'] }`                                                           |
| `http-client-only-in-api` | 请求封装放在别的目录     | `exclude: { from: ['^src/services/'] }`（封装做成了本地包时改用 [`httpPackage`](#options)） |
| 分层规则                  | 暂时改不了的个别历史文件 | `exclude: { from: ['^src/components/LegacyTable\\.vue$'] }`                                 |

:::

你写的例外追加在内置的例外后面，规则的其余内容不变，升级包时照样能拿到改进。

::: tip 例外太多时
一条规则要加一长串例外时，先想想是不是代码结构该调整。存量代码一时改不完的，[记成已知违规](#baseline) 更合适。
:::

## 关闭一条规则，或改级别 {#rules}

```ts
export default defineConfig({
  framework: 'vue',
  rules: {
    'views-not-to-other-views': 'off', // 关闭
    'http-client-only-in-api': 'warn', // 只提醒，不让检查失败
    'no-unused-files': 'error', // 从警告升为错误
  },
})
```

可以写的级别：`'off'`、`'info'`、`'warn'`、`'error'`。改级别和加例外可以一起写：`{ severity: 'warn', exclude: { from: ['^src/legacy/'] } }`。

规则名有类型提示，拼错了编辑器会标红，`pnpm depcheck` 也会报错并列出可用的规则名。

## 现有代码一时改不完 {#baseline}

老项目第一次接入，可能一下子报出几十处问题。不用关规则，也不用一次改完：把现有的问题记成**已知违规**，之后只有新增的才报错。

先生成清单。现有的问题会写进 `.dependency-cruiser-known-violations.json`，把这个文件提交进仓库：

```sh
pnpm depcheck --baseline
```

再在 `depcheck` 脚本里加上 `--ignore-known`：

```json
{
  "scripts": {
    "depcheck": "depcruise src --config .dependency-cruiser.ts --ignore-known --output-type err-long"
  }
}
```

之后清单里的问题只汇总成一行：

```
✔ no dependency violations found (11 modules, 10 dependencies cruised)
‼ 4 known violations ignored. Run with --no-ignore-known to see them.
```

- 想看全部问题：`pnpm depcheck --no-ignore-known`
- 修掉一些之后：`pnpm depcheck --baseline --baseline-mode shrink-only`，把已经修掉的从清单里去掉

## 追加项目自己的规则 {#custom}

`forbidden` 里名字不和内置规则重复的，就是追加的新规则。比如不许再用 lodash：

```ts
export default defineConfig({
  framework: 'vue',
  forbidden: [
    {
      name: 'no-lodash',
      severity: 'error',
      comment: '不要再引入 lodash，用原生方法或 es-toolkit 代替。',
      from: {},
      to: { path: '(^|/)node_modules/lodash/' },
    },
  ],
})
```

`comment` 会作为报错显示出来，要写清楚应该怎么改。追加的规则也能在 `rules` 里按名字改级别、加例外。规则的写法见 dependency-cruiser 的 [规则参考](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md)。

### 整条替换一条内置规则 {#replace}

`forbidden` 里的规则如果和内置规则**同名**，会整条替换掉内置的那一条。只在 `rules` 做不到时才用，比如要改规则的匹配条件本身。替换后，原规则的内容要抄过来再改，包升级后不会跟着更新。

::: details 例子：入口不是 `src/main.ts`（附查看原规则内容的命令）
项目的入口是 `src/index.ts` 时，`no-unused-files` 要从新的入口出发：

```ts
export default defineConfig({
  framework: 'vue',
  forbidden: [
    {
      name: 'no-unused-files',
      severity: 'warn',
      comment: '从入口 index.ts 出发引用不到这个文件，多半是没用的代码：确认没用就删掉。',
      // 改了这里
      from: { path: String.raw`^src/index\.ts$` },
      // 以下照抄内置规则
      to: {
        path: '^src/',
        pathNot: [
          String.raw`(\.(test|spec)\.[cm]?[jt]sx?$|/__tests__/|(^|/)(test-setup|setup-tests|setupTests|vitest\.setup)\.[cm]?[jt]s$|(^|/)test-utils(\.[cm]?[jt]sx?$|/)|^src/testing/)`,
          String.raw`\.d\.[cm]?ts$`,
        ],
        reachable: false,
      },
    },
  ],
})
```

原规则的完整内容可以这样查看：

```sh
node -e "import('@ruleo/depcruise-config').then(({ defineConfig }) => console.log(JSON.stringify(defineConfig({ framework: 'vue' }).forbidden.find((r) => r.name === 'no-unused-files'), null, 2)))"
```

:::

## 全部选项 {#options}

| 选项              | 默认值            | 说明                                                                                                                                                                                                    |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `framework`       | 必填              | `'vue'` 或 `'react'`                                                                                                                                                                                    |
| `sourceDirectory` | `'src'`           | 源码目录，和 depcheck 脚本里的目录保持一致                                                                                                                                                              |
| `tsConfig`        | `'tsconfig.json'` | 用来解析路径别名的 tsconfig                                                                                                                                                                             |
| `httpPackage`     | 不写              | 请求层做成本地 workspace 包时，写包的目录（如 `'packages/http'`）：请求库只能在包里用，应用里只有 api 层能引用这个包，见 [`http-package-only-in-api`](/reference/depcheck/vue#http-package-only-in-api) |
| `rules`           | `{}`              | 按规则名关闭、改级别、加例外                                                                                                                                                                            |
| `forbidden`       | `[]`              | 追加规则，或整条替换某条内置规则                                                                                                                                                                        |
| `options`         | `{}`              | dependency-cruiser 自己的选项，一般不需要改                                                                                                                                                             |

::: details `options` 怎么和内置的选项合并
`options` 和包里内置的选项**浅合并**：写了哪个字段，就整个替换掉内置的那个字段。内置的有：

| 字段                     | 内置的值                             | 作用                                   |
| ------------------------ | ------------------------------------ | -------------------------------------- |
| `doNotFollow`            | `node_modules`、测试文件、包外的文件 | 这些文件留在依赖图里，但不看它们的依赖 |
| `tsConfig`               | 由 `tsConfig` 选项决定               | 解析路径别名                           |
| `tsPreCompilationDeps`   | `true`                               | 能看到 `import type`                   |
| `enhancedResolveOptions` | 按 `exports` 字段解析包              | 和 Node、Vite 的解析方式一致           |

要改 `doNotFollow` 或 `enhancedResolveOptions` 的话，内置的值要一起带上：漏了测试文件的排除，测试文件的依赖也会被检查；漏了 `conditionNames`，msw 这类按条件导出的包会解析不到。内置的值用 `builtInOptions()` 取，在它的基础上追加：

```ts
import { defineConfig, builtInOptions } from '@ruleo/depcruise-config'

// sourceDirectory、tsConfig 改过的话，这里也传一样的
const builtIn = builtInOptions()

export default defineConfig({
  framework: 'vue',
  options: {
    doNotFollow: { path: [...builtIn.doNotFollow.path, '^src/generated/'] },
  },
})
```

:::
