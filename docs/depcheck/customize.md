# 定制规则

预设不改也能用。需要调整时，都写在 `.dependency-cruiser.ts` 里：

| 选项              | 默认值            | 说明                                                                       |
| ----------------- | ----------------- | -------------------------------------------------------------------------- |
| `framework`       | 必填              | `'vue'` 或 `'react'`                                                       |
| `sourceDirectory` | `'src'`           | 被检查的源码目录，和 depcheck 脚本里的目录保持一致                         |
| `tsConfig`        | `'tsconfig.json'` | 用来解析路径别名的 tsconfig。create-vue 生成的项目写 `'tsconfig.app.json'` |
| `rules`           | `{}`              | 按规则名关闭、改级别、加例外，见 [下文](#rules)                            |
| `forbidden`       | `[]`              | 追加规则，或整条替换某条内置规则，见 [下文](#custom)                       |
| `options`         | `{}`              | dependency-cruiser 的高级选项，见 [下文](#options)                         |

下面按常见的需求列出写法，从影响最小的说起。

## 现有代码一时改不完 {#baseline}

老项目第一次接入，或者新加了一条规则，可能一下子报出几十处问题。规则本身没问题，只是存量代码改不完时，不要关掉规则，而是把现有的问题**记成已知违规**：已有的不再报，新增的照样报错。

这是 dependency-cruiser 自带的功能。先生成一份已知违规的清单：

```sh
pnpm exec depcruise src --config .dependency-cruiser.ts --output-type baseline --output-to .dependency-cruiser-known-violations.json
```

```
baseline  : 5 violations

  new     : 5 (running in 'full' mode => added to the baseline)
  same    : 0
  stale   : 0
```

再在 depcheck 脚本里加上 `--ignore-known`：

```json
{
  "scripts": {
    "depcheck": "depcruise src --config .dependency-cruiser.ts --ignore-known --output-type err-long"
  }
}
```

之后运行时，已知的问题只汇总成一行：

```
✔ no dependency violations found (12 modules, 12 dependencies cruised)
‼ 5 known violations ignored. Run with --no-ignore-known to see them.
```

新写的代码如果有违规，照样报错：

```
  error stores-not-to-views-router-components-composables: src/stores/user.ts → src/components/UserCard.vue
    stores（Pinia）只能依赖 api / types / utils。需要把 store 和其他逻辑组合时，在 composables/
    里组合。


x 1 dependency violations (1 errors, 0 warnings). 13 modules, 14 dependencies cruised.
‼ 5 known violations ignored. Run with --no-ignore-known to see them.
```

清单文件要提交进仓库：它就是一份「还欠多少」的记录。修掉一些之后重新运行生成命令，清单会跟着缩短。想看全部问题时，加 `--no-ignore-known` 运行一次。

## 关闭一条规则，或改它的级别 {#rules}

用 `rules`，按规则名写：

```ts
import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({
  framework: 'vue',
  rules: {
    'views-not-to-other-views': 'off', // 关闭
    'http-client-only-in-api': 'warn', // 只提醒，不让检查失败
    'no-unused-files': 'error', // 从警告升为错误
  },
})
```

可以写的级别：`'off'`（关闭）、`'info'`、`'warn'`、`'error'`。规则的内容不变，只改级别，以后升级包时规则的改进照样能拿到。

规则名有类型提示：编辑器会按 `framework` 补全这个预设的规则名，拼错或者写了别的框架的规则名会标红。用 `.mjs` 写配置、没有类型检查时，运行 depcheck 也会直接报错并列出可用的规则名，不会出现「以为关掉了，其实没生效」。

## 给规则加例外 {#exclude}

规则整体没问题，只是个别文件、个别包要放过时，在 `rules` 里写成对象，用 `exclude` 加例外：

```ts
export default defineConfig({
  framework: 'vue',
  rules: {
    // src/modules/ 下的文件经 import.meta.glob 加载，查不到引用
    'no-unused-files': { exclude: { to: ['^src/modules/'] } },
    // Nuxt 的 #imports 是虚拟模块，磁盘上没有这个文件
    'not-to-unresolvable': { exclude: { to: ['^#imports$'] } },
    // src/mocks/ 只在开发时加载，可以用 devDependencies 里的 msw
    'not-to-dev-dep': { exclude: { from: ['^src/mocks/'] } },
  },
})
```

例外**追加**在包里已有的例外后面，不会替换它们；规则的其余内容也不变，升级包时照样能拿到改进。

### `from` 还是 `to`

每条报错都是「某个文件引用了某个东西」，例外加在哪一侧，看你想放过的是哪一边：

- **`from`：引用方**，也就是写 `import` 的那个文件。想让某些文件「可以这样引用」时用它
- **`to`：被引用的**文件或包。想让某些文件或包「可以被这样引用」时用它

报错里箭头左边是 `from`、右边是 `to`。常见的几种：

| 规则                      | 典型的例外                       | 写法                                                        |
| ------------------------- | -------------------------------- | ----------------------------------------------------------- |
| `no-unused-files`         | 经 `import.meta.glob` 加载的目录 | `exclude: { to: ['^src/modules/'] }`                        |
| `not-to-unresolvable`     | 其他构建插件的虚拟模块           | `exclude: { to: ['^#imports$'] }`                           |
| `not-to-dev-dep`          | 只在开发时加载的目录（如 mock）  | `exclude: { from: ['^src/mocks/'] }`                        |
| `http-client-only-in-api` | 请求封装放在别的目录             | `exclude: { from: ['^src/services/'] }`                     |
| 分层规则                  | 暂时改不了的个别历史文件         | `exclude: { from: ['^src/components/LegacyTable\\.vue$'] }` |

`no-unused-files` 有点特殊：报告的是文件自己，箭头两边都是它，例外写在 `to`。

### 正则怎么写

例外是正则，匹配的是相对项目根目录的路径（如 `src/modules/order.ts`），或者 import 里写的模块名（如 `#imports`）：

- 用 `^` 开头锁定位置：`'^src/modules/'` 只匹配 `src/modules/` 下的文件，不会误中 `src/foo/src/modules/`
- 点要转义：`'\\.vue$'`。在 TypeScript 里用 ``String.raw`\.vue$` `` 可以少写一层反斜杠
- 正则写错时（比如括号没配对），`defineConfig` 会直接报错，指出是哪条规则的哪一侧

改级别和加例外可以一起写：`{ severity: 'warn', exclude: { from: ['^src/legacy/'] } }`。

::: tip 例外太多时
例外是给少数特殊情况用的。如果一条规则要加一长串例外，先想想是不是代码结构该调整；存量代码一时改不完，用上面的 [baseline](#baseline) 更合适：它记下的是具体的违规，新代码照样受约束。
:::

## 追加项目自己的规则 {#custom}## 追加项目自己的规则 {#custom}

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

`comment` 会作为报错显示出来，写清楚「应该怎么改」。追加的规则也能在 `rules` 里按名字调整级别和加例外。

### 整条替换一条内置规则 {#replace}

`forbidden` 里的规则如果和内置规则**同名**，会整条替换掉内置的那一条。只有 `rules` 做不到时才这样用，比如要改规则的匹配条件本身。

例子：项目的入口不是 `src/main.ts`（或 `main.tsx`）而是 `src/index.ts`，`no-unused-files` 要从新的入口出发：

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
          String.raw`(\.(test|spec)\.[cm]?[jt]sx?$|/__tests__/|(^|/)(test-setup|setup-tests|setupTests|vitest\.setup)\.[cm]?[jt]s$|(^|/)test-utils(\.[cm]?[jt]sx?$|/)|(^|/)testing/)`,
          String.raw`\.d\.[cm]?ts$`,
        ],
        reachable: false,
      },
    },
  ],
})
```

::: warning 整条替换意味着要自己维护
同名规则会**完整替换**内置的那一条，所以要把原规则的内容抄过来再改，`comment` 也要写上（它就是报错时的说明）。包升级后，抄过来的这份不会跟着更新。所以能用 `rules` 解决的，就不要用 `forbidden`。

原规则的完整内容可以这样查看：

```sh
node -e "import('@ruleo/depcruise-config').then(({ defineConfig }) => console.log(JSON.stringify(defineConfig({ framework: 'vue' }).forbidden.find((r) => r.name === 'no-unused-files'), null, 2)))"
```

:::

规则的写法（`from`、`to`、`path`、`pathNot`、`dependencyTypes` 等）见 dependency-cruiser 的 [规则参考](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md)。

## 高级选项 {#options}

`options` 会和本包内置的 dependency-cruiser 选项**浅合并**：写了哪个字段，就整个替换掉内置的那个字段。内置的选项包括：

| 字段                     | 内置的值                             | 作用                                   |
| ------------------------ | ------------------------------------ | -------------------------------------- |
| `doNotFollow`            | `node_modules`、测试文件、包外的文件 | 这些文件留在依赖图里，但不看它们的依赖 |
| `tsConfig`               | 由 `tsConfig` 选项决定               | 解析路径别名                           |
| `tsPreCompilationDeps`   | `true`                               | 能看到 `import type`                   |
| `enhancedResolveOptions` | 按 `exports` 字段解析包              | 和 Node、Vite 的解析方式一致           |

一般不需要改。要改 `doNotFollow` 的话，记得把测试文件和包外文件的排除一起带上，否则测试文件的依赖也会被检查。
