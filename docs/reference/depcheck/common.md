# 通用规则

这一页的规则在 Vue 和 React 预设里都有，和框架无关：循环依赖 1 条，依赖卫生 5 条，接口 mock 4 条。各预设的分层和框架特有的约束，见 [Vue 预设](./vue) 和 [React 预设](./react)。

| 规则                                                              | 级别 | 管什么                           |
| ----------------------------------------------------------------- | ---- | -------------------------------- |
| [`no-circular`](#no-circular)                                     | 错误 | 不能出现 A → B → A 这样的环      |
| [`no-non-package-json`](#no-non-package-json)                     | 错误 | 用到的包要在 package.json 里声明 |
| [`not-to-unresolvable`](#not-to-unresolvable)                     | 错误 | 引用的路径要能解析到文件         |
| [`not-to-dev-dep`](#not-to-dev-dep)                               | 错误 | 业务代码不引用 devDependencies   |
| [`not-to-test`](#not-to-test)                                     | 错误 | 业务代码不引用测试文件           |
| [`no-unused-files`](#no-unused-files)                             | 警告 | 从入口引用不到的文件             |
| [`not-to-mocks`](#not-to-mocks)                                   | 错误 | 业务代码不引用 `src/mocks/`      |
| [`mocks-only-dynamic-in-entry`](#mocks-only-dynamic-in-entry)     | 错误 | 入口文件只动态加载 `src/mocks/`  |
| [`msw-only-in-mocks`](#msw-only-in-mocks)                         | 错误 | msw 只在 `src/mocks/` 和测试里用 |
| [`mocks-only-to-api-types-utils`](#mocks-only-to-api-types-utils) | 错误 | mock 只引用 api、types、utils    |

## 循环依赖 {#circular}

### `no-circular` {#no-circular}

A 引用 B、B 又引用 A（或者经过更多文件绕回来），就是循环依赖。它会让模块的初始化顺序变得不确定，出现「拿到的值是 `undefined`」这类难查的问题，也让代码没法单独拆出去。

只看运行时的依赖：环上只要有一处是 `import type`，就不算循环，因为类型引用编译后就消失了。

**怎么改**：找出两边共同依赖的那部分，抽到更低的一层（通常是 `utils/` 或 `types/`），让两边都去引用它。

## 依赖卫生 {#hygiene}

改编自 dependency-cruiser 自带的推荐规则。

### `no-non-package-json` {#no-non-package-json}

**用到的包必须在 package.json 里声明。** 只是碰巧能装上（比如被别的包间接装进来）的包，换一台机器、升级一次依赖就可能消失。AI 写代码时经常引用了新包却忘了加依赖。

**怎么改**：`pnpm add 包名`。只在开发和测试时用的，加 `-D`。

### `not-to-unresolvable` {#not-to-unresolvable}

**引用的路径必须能解析到真实文件。** 通常是拼写错误、文件被移动或删除了、路径别名没有写进 tsconfig，或者引用了 npm 包却忘了 `pnpm add`（pnpm 下没声明的包一般解析不到，报的是这一条，不是上面的 `no-non-package-json`）。

构建插件提供的「虚拟模块」在磁盘上不存在，已经默认放过：`virtual:*`（Vite 插件常用，如 `virtual:uno.css`）、`~icons/*`（unplugin-icons）、`vue-router/auto-routes`（vue-router 5 的约定式路由，原 unplugin-vue-router）。用到别的虚拟模块时加一个例外，比如 Nuxt 的 `#imports`：

```ts
rules: { 'not-to-unresolvable': { exclude: { to: ['^#imports$'] } } }
```

### `not-to-dev-dep` {#not-to-dev-dep}

**业务代码不能引用 devDependencies 里的包。** 部署时可能只安装 `dependencies`，到时运行时才发现少了包。

不算违规的情况：

- 只引用类型：`import type { ... } from 'vitest'`
- 类型声明文件里的三斜线引用：`env.d.ts` 里的 `/// <reference types="vite/client" />`
- 测试文件里的引用（测试文件自己的依赖都不检查）
- `src/mocks/` 里的引用：它只在开发环境和测试里加载，msw 本来就该是开发依赖（见 [接口 mock](#mocks)）

**怎么改**：运行时要用的包挪到 `dependencies`；只有测试用的代码，放进测试文件里。

其他只在开发环境加载的目录（比如入口文件里 `if (import.meta.env.DEV)` 才加载的调试面板），可以放过它：

```ts
rules: { 'not-to-dev-dep': { exclude: { from: ['^src/debug/'] } } }
```

### `not-to-test` {#not-to-test}

**业务代码不能引用测试文件。** 这里的测试文件包括：

- `*.test.*`、`*.spec.*`、`__tests__/` 目录
- 测试初始化文件：`test-setup.ts`、`setupTests.ts`、`vitest.setup.ts`
- 测试工具：`test-utils.ts(x)`（Testing Library 的惯例）、源码目录下第一层的 `testing/` 目录（`src/testing/`，Bulletproof React 的惯例）

业务目录里叫 `testing` 的（比如页面 `src/pages/testing/`）不算测试文件：只有 `src/testing/` 算，否则那个目录的依赖就不再检查了。

**怎么改**：测试和业务都要用的代码（比如造数据的函数），放在业务目录里，由测试去引用它。

### `no-unused-files`（警告） {#no-unused-files}

**从入口 `src/main.ts`（React 是 `src/main.tsx`）出发引用不到的文件。** 这种文件多半是改代码时留下的死代码：组件不用了却没删、函数被替换了还留着旧的。路由表里 `() => import('@/views/Home.vue')`、`lazy(() => import('@/pages/Home'))` 这样懒加载的页面能正确识别为「被用到」。Vue 预设还把页面文件（`views/`、`pages/` 下不在 `components/` 里的 `.vue`）也当成入口：约定式路由的页面由插件经虚拟模块 `vue-router/auto-routes` 加载，沿着 import 找不到它们；页面引用的组件照常检查。

这条规则是警告，不会让检查失败，因为有些文件确实会被误报：

- 通过 `import.meta.glob` 批量加载的文件，dependency-cruiser 看不到这种引用
- 只被构建配置（`vite.config.ts`）或测试用到的文件

类型声明文件（`*.d.ts`）、测试文件和 `src/mocks/` 不报（测试用的 mock server 只被 test-setup 引用）。没有入口文件的项目（比如组件库）这条规则不生效。

**怎么改**：确认没用就删掉。是误报的话，把这些文件排除掉：

```ts
rules: { 'no-unused-files': { exclude: { to: ['^src/modules/'] } } }
```

入口不是 `src/main.ts` / `src/main.tsx` 的项目，见 [定制规则：整条替换一条内置规则](/guide/depcheck/customize#replace)。

## 接口 mock {#mocks}

`src/mocks/` 放 [MSW](https://mswjs.io/) 的接口 mock：`handlers.ts` 写每个接口返回什么，`browser.ts` 在开发环境里拦截请求，`server.ts` 在测试里拦截请求。它不属于任何一层，和业务代码之间只有两条通路：入口文件在开发环境动态加载它，test-setup 在测试时启动它。模板里的写法见 [接口数据和 mock](/guide/project#data)。

### `not-to-mocks` {#not-to-mocks}

**业务代码不能引用 `src/mocks/`。** mock 数据一旦被业务代码用上，生产环境就会带着假数据，或者因为 msw 是开发依赖而直接报错。

不算违规的情况：

- 入口文件 `src/main.ts`（React 是 `src/main.tsx`）：在 `import.meta.env.DEV` 时动态加载 `./mocks/browser`（只能动态加载，见下一条）
- 测试文件和 test-setup

**怎么改**：业务代码需要的数据从 `api/` 请求，开发时由 mock 拦截返回。

### `mocks-only-dynamic-in-entry` {#mocks-only-dynamic-in-entry}

**入口文件只能动态加载 `src/mocks/`。** 入口文件是 `not-to-mocks` 唯一放行的业务文件，但静态 `import` 会让 mock 数据和 msw 一起打进生产包，只有动态 `import()` 放在 `import.meta.env.DEV` 的判断里，构建时才会整段去掉。`import type` 也算静态引用：入口文件没有理由用到 mock 的类型。

```ts
// ✗ 静态引用
import { worker } from './mocks/browser'

// ✓ 开发环境才动态加载
if (import.meta.env.DEV) {
  const { worker } = await import('./mocks/browser')
  await worker.start()
}
```

**怎么改**：按上面的写法改成动态 `import()`。

::: warning 查不到的情况
规则只看引用是不是动态的，看不出外面有没有 `import.meta.env.DEV` 的判断。直接写 `await import('./mocks/browser')` 也能通过，但生产环境同样会加载 mock，这一点要靠写法约定保证。
:::

### `msw-only-in-mocks` {#msw-only-in-mocks}

**msw 只能在 `src/mocks/` 和测试文件里使用。** 散落在各处的 `http.get(...)` 会让同一个接口有好几份 mock，改接口时漏改。

**怎么改**：新的接口 mock 写进 `mocks/handlers.ts`。某个测试要换一种返回（出错、空列表），在测试里用 `server.use(...)` 覆盖，测试结束后自动复原。

### `mocks-only-to-api-types-utils` {#mocks-only-to-api-types-utils}

**`src/mocks/` 只能引用 `api/`、`types/`、`utils/`。** mock 模拟的是后端，返回的数据要和真实接口一致：按接口数据的类型来写，接口字段一改，mock 就报类型错误。引用组件、composables、store 说明 mock 在做业务逻辑。

**怎么改**：mock 里只造数据，用到的类型从 `types/` 引用；要转换的接口，后端原样的类型在 `api/` 里。

## 检查的范围 {#scope}

所有规则共同的约定：

- **引用的写法**：静态 `import`、`import type`、`export ... from`、只为副作用的 `import './x'`、动态 `import()`；`.ts`、`.tsx`、`.js`、`.jsx` 文件，以及 `.vue` 文件 `<script>` 里的这些写法
- **类型引用也算**：分层规则对 `import type` 同样生效；循环依赖和少数规则只看运行时依赖，会在各自的说明里写明
- **路径别名**：按配置的 tsconfig 的 `paths` 解析
- **测试文件**：自己的依赖不检查（测试可以引用任何东西），但业务代码引用测试文件会报 `not-to-test`
- **monorepo 里的其他包**：通过 workspace 引用的其他包不往下检查，由那个包自己的 depcheck 负责

## 把配置读成数据：describeConfig {#describe}

`defineConfig` 的返回值是 dependency-cruiser 的配置，里面只有一条条正则，看不出用的是哪个预设。要把分层表交给别的工具（`pnpm ruleo info` 就是这样拿到分层的，见 [ruleo 的命令](/cli/reference#info)），用 `describeConfig`：

```ts
import { defineConfig, describeConfig } from '@ruleo/depcruise-config'

const config = defineConfig({ framework: 'vue' })
const description = describeConfig(config)
```

```json
{
  "framework": "vue",
  "sourceDirectory": "src",
  "layers": [
    {
      "name": "components",
      "directories": ["src/components"],
      "description": "可复用的组件，数据通过 props 传入",
      "canImport": ["composables", "stores", "types", "utils"]
    }
  ],
  "conventions": [
    {
      "paths": ["src/mocks/"],
      "description": "接口 mock（MSW），不属于任何一层：业务代码不能引用它，msw 只在这里和测试文件里用，它自己只能引用 api、types、utils",
      "rules": ["not-to-mocks", "msw-only-in-mocks", "mocks-only-to-api-types-utils"]
    }
  ]
}
```

上面只留了一层和一条约定，完整的结果里 Vue 预设有 8 层、8 条约定。

| 字段                   | 含义                                                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `framework`            | 用的哪个预设                                                                                                                 |
| `sourceDirectory`      | 源码目录，相对运行 depcruise 的目录                                                                                          |
| `layers`               | 层，从上到下                                                                                                                 |
| `layers[].directories` | 属于这一层的目录，带着源码目录；有别名时不止一个                                                                             |
| `layers[].description` | 这一层放什么，和预设页分层表的「放什么」一列相同                                                                             |
| `layers[].canImport`   | 可以引用的其他层（同层之间总是可以）                                                                                         |
| `layers[].customized`  | 这一层在配置里改过的分层规则（整条替换，或加了 `exclude` 例外），没有时不出现                                                |
| `conventions`          | 分层以外的目录约定：入口文件、`mocks/`、测试文件、页面文件等                                                                 |
| `conventions[].paths`  | 约定管的路径：目录以 `/` 结尾，`*`、`<名字>` 表示任意一段，`{a,b}` 表示几种写法都算（入口文件是 `src/main.{ts,tsx,js,jsx}`） |
| `conventions[].rules`  | 检查这条约定的规则，只列还生效的                                                                                             |
| `extraRules`           | `forbidden` 里另加的规则（名字不是预设里的），只列还生效的；没有时不出现                                                     |

给出的是**生效的**配置，不是预设的原样：

| 配置里写了                                  | 结果                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| `sourceDirectory: 'app'`                    | 目录和路径都换成 `app/` 开头                                              |
| `rules: { 'components-not-to-api': 'off' }` | components 的 `canImport` 里多出 `api`                                    |
| 只改级别（`'warn'`）                        | 不变：还是会报，算不能引用                                                |
| `forbidden` 里写同名规则整条替换            | 这一层多出 `customized`，列出被替换的规则名；`canImport` 仍按原来的规则算 |
| `rules` 里给分层规则加了 `exclude` 例外     | 同上：这一层多出 `customized`，例外放过了什么读不出来                     |
| `forbidden` 里另加了规则（新名字）          | 多出 `extraRules`，列出规则名；它们限制了什么读不出来，`layers` 不变      |
| 一条约定对应的规则都关了                    | 这条约定不再给出                                                          |
| `httpPackage: 'packages/http'`              | 请求库的约定换成请求包的目录                                              |

要传 `defineConfig` 的返回值本身。手写的配置、展开后重新拼的对象（`{ ...defineConfig(...) }`）认不出来，返回 `undefined`。
