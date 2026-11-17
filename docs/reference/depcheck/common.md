# 通用规则

这一页的规则在 Vue 和 React 预设里都有，和框架无关：循环依赖 1 条，依赖卫生 5 条。各预设的分层和框架特有的约束，见 [Vue 预设](./vue) 和 [React 预设](./react)。

| 规则                                          | 级别 | 管什么                           |
| --------------------------------------------- | ---- | -------------------------------- |
| [`no-circular`](#no-circular)                 | 错误 | 不能出现 A → B → A 这样的环      |
| [`no-non-package-json`](#no-non-package-json) | 错误 | 用到的包要在 package.json 里声明 |
| [`not-to-unresolvable`](#not-to-unresolvable) | 错误 | 引用的路径要能解析到文件         |
| [`not-to-dev-dep`](#not-to-dev-dep)           | 错误 | 业务代码不引用 devDependencies   |
| [`not-to-test`](#not-to-test)                 | 错误 | 业务代码不引用测试文件           |
| [`no-unused-files`](#no-unused-files)         | 警告 | 从入口引用不到的文件             |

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

**引用的路径必须能解析到真实文件。** 通常是拼写错误、文件被移动或删除了、路径别名没有写进 tsconfig。

构建插件提供的「虚拟模块」在磁盘上不存在，已经默认放过：`virtual:*`（Vite 插件常用，如 `virtual:uno.css`）、`~icons/*`（unplugin-icons）、`vue-router/auto-routes`（unplugin-vue-router）。用到别的虚拟模块时加一个例外，比如 Nuxt 的 `#imports`：

```ts
rules: { 'not-to-unresolvable': { exclude: { to: ['^#imports$'] } } }
```

### `not-to-dev-dep` {#not-to-dev-dep}

**业务代码不能引用 devDependencies 里的包。** 部署时可能只安装 `dependencies`，到时运行时才发现少了包。

不算违规的情况：

- 只引用类型：`import type { ... } from 'vitest'`
- 类型声明文件里的三斜线引用：`env.d.ts` 里的 `/// <reference types="vite/client" />`
- 测试文件里的引用（测试文件自己的依赖都不检查）

**怎么改**：运行时要用的包挪到 `dependencies`；只有测试用的代码，放进测试文件里。

只在开发环境加载的目录（比如用 msw 的 `src/mocks/`，在入口文件里 `if (import.meta.env.DEV)` 才加载），可以放过它：

```ts
rules: { 'not-to-dev-dep': { exclude: { from: ['^src/mocks/'] } } }
```

### `not-to-test` {#not-to-test}

**业务代码不能引用测试文件。** 这里的测试文件包括：

- `*.test.*`、`*.spec.*`、`__tests__/` 目录
- 测试初始化文件：`test-setup.ts`、`setupTests.ts`、`vitest.setup.ts`
- 测试工具：`test-utils.ts(x)`（Testing Library 的惯例）、`testing/` 目录（Bulletproof React 的惯例）

**怎么改**：测试和业务都要用的代码（比如造数据的函数），放在业务目录里，由测试去引用它。

### `no-unused-files`（警告） {#no-unused-files}

**从入口 `src/main.ts`（React 是 `src/main.tsx`）出发引用不到的文件。** 这种文件多半是改代码时留下的死代码：组件不用了却没删、函数被替换了还留着旧的。路由表里 `() => import('@/views/Home.vue')`、`lazy(() => import('@/pages/Home'))` 这样懒加载的页面能正确识别为「被用到」。

这条规则是警告，不会让检查失败，因为有些文件确实会被误报：

- 通过 `import.meta.glob` 批量加载的文件，dependency-cruiser 看不到这种引用
- 只被构建配置（`vite.config.ts`）或测试用到的文件

类型声明文件（`*.d.ts`）和测试文件不报。没有入口文件的项目（比如组件库）这条规则不生效。

**怎么改**：确认没用就删掉。是误报的话，把这些文件排除掉：

```ts
rules: { 'no-unused-files': { exclude: { to: ['^src/modules/'] } } }
```

入口不是 `src/main.ts` / `src/main.tsx` 的项目，见 [定制规则：整条替换一条内置规则](/guide/depcheck/customize#replace)。

## 检查的范围 {#scope}

所有规则共同的约定：

- **引用的写法**：静态 `import`、`import type`、`export ... from`、只为副作用的 `import './x'`、动态 `import()`；`.ts`、`.tsx`、`.js`、`.jsx` 文件，以及 `.vue` 文件 `<script>` 里的这些写法
- **类型引用也算**：分层规则对 `import type` 同样生效；循环依赖和少数规则只看运行时依赖，会在各自的说明里写明
- **路径别名**：按配置的 tsconfig 的 `paths` 解析
- **测试文件**：自己的依赖不检查（测试可以引用任何东西），但业务代码引用测试文件会报 `not-to-test`
- **monorepo 里的其他包**：通过 workspace 引用的其他包不往下检查，由那个包自己的 depcheck 负责
