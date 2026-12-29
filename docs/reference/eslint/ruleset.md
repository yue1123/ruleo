# ESLint 规则集的构成

这篇讲规则集里有什么、怎么叠起来、为什么有些地方比常见的预设严。每一条规则的说明和正反例在 [Lint 规则](./rules) 页。

## 规则从哪里来 {#sources}

规则按主题分组，每组以一个社区预设为基础，再按本项目的约定补充或关闭：

| 分组           | 基础                                                   | 主要检查什么                                                                                                                                                          |
| -------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JavaScript     | `@eslint/js` recommended                               | 常见错误，加上 `eqeqeq`、复杂度、参数个数等补充                                                                                                                       |
| TypeScript     | typescript-eslint strict                               | 类型写法、`import type`、命名规范                                                                                                                                     |
| unicorn        | eslint-plugin-unicorn recommended                      | 更现代、更一致的写法；要求用 ES2023 之后 API 的规则关掉了，类型库里没有                                                                                               |
| import         | eslint-plugin-import-x、unused-imports                 | 重复导入、导入位置；自动删除未使用的 import                                                                                                                           |
| 排序           | eslint-plugin-perfectionist                            | import / export 的顺序，全部可以自动修复                                                                                                                              |
| JSDoc          | eslint-plugin-jsdoc                                    | 只检查已写的注释是否正确，不强制写注释                                                                                                                                |
| antfu          | eslint-plugin-antfu                                    | 顶层函数用 `function` 声明，链式调用换行一致                                                                                                                          |
| 压掉检查的注释 | eslint-comments、`no-warning-comments`                 | `eslint-disable` 必须写原因，见 [下文](#no-bypass)                                                                                                                    |
| 测试           | @vitest/eslint-plugin                                  | 测试里不准留 `.only`、`.skip`                                                                                                                                         |
| React          | eslint-plugin-react-hooks、@eslint-react               | Hooks 规则（含 React Compiler 规则）和组件写法，`react: true` 时开启；和 oxlint 查同一个问题的规则交给 oxlint，见 [与 oxlint 分工](/guide/eslint/oxlint#eslint-react) |
| Vue            | eslint-plugin-vue flat/recommended                     | 模板和 `<script setup>` 的写法，`vue: true` 时开启                                                                                                                    |
| 无障碍         | eslint-plugin-vuejs-accessibility recommended          | 图片的替代文本、表单控件的标签、可点击的元素支持键盘等，`vue: true` 时开启，见 [下文](#a11y)                                                                          |
| Tailwind       | eslint-plugin-better-tailwindcss、本包的 `ruleo/` 规则 | 热区类名写错、拼接的类名、重复的类名、v3 旧类名、规范写法、热区和 `after:` 冲突，`tailwind: { entryPoint }` 时开启，见 [用 ESLint 检查类名](/guide/tailwind#lint)     |
| TanStack Query | @tanstack/eslint-plugin-query recommended              | `queryFn` 用到的变量要写进 `queryKey` 等，`tanstackQuery: true` 时开启，见 [下文](#tanstack-query)                                                                    |
| 项目约定       | `no-restricted-syntax`、`no-restricted-imports`        | 只用命名导出（`export { x as default }` 也算默认导出）、不用 `const enum`、工具函数用 es-toolkit（拦下 lodash 等，包括 `import('lodash')`）                           |

### 规则名保留社区前缀 {#prefix}

插件都用社区通用的前缀注册（`@typescript-eslint/`、`unicorn/`、`import/`、`react-hooks/`、`vue/`、`vuejs-accessibility/`），不改成本包自己的名字：报错里的规则名能直接搜到官方文档，AI agent 也更熟悉这些名字，和 oxlint 的规则名也对得上。`import/` 实际由 eslint-plugin-import-x 提供，仍然注册成 `import/`。本包自己写的规则用 `ruleo/` 前缀（如 `ruleo/no-hit-area-after`），和 `@ruleo/stylelint-config` 的自定义规则一致。

## 比常见预设严的地方 {#strict}

### 约定写成规则

常见的预设只查「写错了」，本包还查「不符合约定」，比如只用命名导出（命名导出让搜索和重命名更可靠）、类型导入写 `import type`、import 按固定顺序排列。约定写成规则后，人和 agent 都不用记，编辑器里就能看到，能自动修的直接修好。

本包自己写的报错信息会带上原因，agent 读报错就知道为什么、改成什么：

```
使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）
```

### 收紧绕过检查的写法 {#no-bypass}

被检查拦住时，最省事的办法往往不是修好代码，而是让检查闭嘴：写个 `any`、加一行 `eslint-disable`、把失败的测试 `.skip` 掉。这类改动通常只有一行，混在大段 diff 里很难被注意到，agent 尤其容易走这条捷径。所以能禁止的禁止，禁止不了的要求写明原因，让它们在 review 时显眼：

| 写法                                                | 处理                                                |
| --------------------------------------------------- | --------------------------------------------------- |
| `any`                                               | 报错（typescript-eslint strict 默认如此，本包保留） |
| `eslint-disable`、`@ts-ignore`                      | 必须点名规则并写原因                                |
| `oxlint-disable`                                    | 不允许，会报错。统一写 `eslint-disable`             |
| `@ts-nocheck`、测试里的 `.skip`、覆盖率 ignore 注释 | 不允许                                              |
| 测试里残留的 `.only`                                | 不允许：它让其他测试被静默跳过，CI 却显示通过       |

遇到确实需要压掉的情况怎么写，见 [处理 ESLint 报错](/guide/eslint/fixing#disable)。

### 同一件事只用一个库 {#one-library}

工具函数统一用 [es-toolkit](https://es-toolkit.dev/)：`no-restricted-imports` 拦下 lodash、lodash-es（包括 `lodash/debounce`、`lodash.debounce` 这类单函数包）、underscore、ramda，以及 `es-toolkit/compat`（替换 lodash 用的兼容层，新代码用主入口）。报错里写明改用什么，原生 API 能做的直接用原生。

逐帧执行统一用 [`@ruleo/frame`](/reference/frame)：`no-restricted-globals`、`no-restricted-properties` 拦下直接调用的 `requestAnimationFrame`、`cancelAnimationFrame`（包括 `window.requestAnimationFrame` 等写法），报错里写明读写分步的用法，以及普通界面动画先考虑 CSS、`<Transition>`、`element.animate()`。

使用方在自己的配置里写 `no-restricted-imports` 时，会整条替换掉这份列表（ESLint 规则的选项不合并），要自己带上这几项。为什么选 es-toolkit，见 [架构决策：模板的数据请求和工具库](/design/decisions/data-libraries)。

## TanStack Query {#tanstack-query}

`tanstackQuery: true` 时开启 [@tanstack/eslint-plugin-query](https://tanstack.com/query/latest/docs/eslint/eslint-plugin-query) 的 recommended 规则，`@tanstack/vue-query` 和 `@tanstack/react-query` 都检查，最常碰到的是 `exhaustive-deps`：`queryFn` 用到的变量没写进 `queryKey`，参数变了也不会重新请求。

- 关掉了 `no-void-query-fn`：它要类型信息，本包不开类型感知的规则，开着也永远不报
- `stable-query-client`、`no-unstable-deps` 只对 React 生效
- 插件只看 import 的模块名，本包不依赖 TanStack Query 本身

## 无障碍 {#a11y}

`vue: true` 时开启 [eslint-plugin-vuejs-accessibility](https://vue-a11y.github.io/eslint-plugin-vuejs-accessibility/) 的 recommended 规则，检查模板里读屏软件和只用键盘的人用不了的写法：图片没有 `alt`、输入框没有标签、给 `<div>` 绑定 `@click`、`tabindex` 写正数等。规则只看模板，全部由 ESLint 执行。

和 recommended 不同的三处：

- `label-has-for`：recommended 要求 `<label>` 既包住控件、又写 `for`。HTML 里这两种写法各自都能把标签和控件关联起来，所以改成满足其一即可
- `anchor-has-content`：`<RouterLink>` 渲染出来就是 `<a>`，也检查它有没有内容
- `form-control-has-label`：没写 `type` 的 `<input>` 也检查（浏览器把它当成文本框，插件会跳过）；带 `v-bind="对象"` 的不检查，`type` 和标签可能在对象里

规则看不到组件内部，有两种情况要知道：

- 标题、链接里只放了一个组件（如 `<h1><PackageName /></h1>`）时，规则认为它们没有内容。组件确实渲染文字的，在 `heading-has-content`、`anchor-has-content` 的 `accessibleChildren` 选项里写上组件名，写法见 [只对一部分文件调整](/guide/eslint/customize#files)；`anchor-has-content` 要连同 `components: ['RouterLink']` 一起写（选项整条替换）
- 自定义组件上的 `@click` 不检查（`click-events-have-key-events` 只看原生元素），组件自己内部要用 `<button>` 这类能聚焦的元素

`no-static-element-interactions` 把 `@mouseenter` / `@mouseleave` 也算成交互，`mouse-events-have-key-events` 要求它们配上 `@focus` / `@blur`（或 `@focusin` / `@focusout`）：只做悬停高亮的元素也会报错。悬停显示的内容键盘用户也需要时，补上 `@focusin` / `@focusout`；纯视觉效果先考虑 CSS 的 `:hover`，确实要用 JS 的写 `eslint-disable` 并说明原因。

React 项目暂时没有无障碍规则：`eslint-plugin-jsx-a11y` 还不支持 ESLint 10，原因见 [架构决策](/design/decisions/lint#修订记录)。

## 不包含什么 {#excluded}

- **格式类规则**（缩进、引号、分号、换行）：交给 Prettier 自动修好，不让格式问题出现在 lint 报错里，和真正的代码问题抢注意力
- **类型感知规则**（需要完整类型信息的规则，如 `no-floating-promises`）：它们会让 ESLint 慢很多

## 规则怎么叠起来 {#compose}

`defineConfig` 返回一个 ESLint flat config 数组。ESLint 对每个文件从前往后合并这些配置，后面的覆盖前面的：

```mermaid
flowchart TB
  base[1 基础设置<br/>.gitignore 和默认忽略的目录、tsconfigRootDir] --> rules
  subgraph rules [2 通用规则：上表中除框架以外的分组]
    direction LR
    js[JavaScript] --> comments[注释] --> ts[TypeScript] --> more[……] --> tests[测试]
  end
  rules --> fw[3 框架规则<br/>react / vue / tailwind / tanstackQuery 开启时才有]
  fw --> project[4 项目约定]
  project --> disables[5 按文件类型放宽]
  disables --> user[6 你自己的配置<br/>defineConfig 后面的参数]
  user --> ox[7 关掉 oxlint 负责的规则]
  class user ghHit
```

- 你自己的配置排在第 6 步，能覆盖前面所有的规则，写法见 [定制规则](/guide/eslint/customize)
- 第 7 步排在最后，所以 oxlint 负责的规则不能在 `eslint.config.ts` 里改，见 [与 oxlint 分工](/guide/eslint/oxlint#adjust)

每一步在配置里都有名字（如 `ruleo/typescript/rules`），用 config inspector 查看时能看到每条规则来自哪一步。

## 按文件类型调整 {#file-types}

同一套规则作用于不同类型的文件时，有些地方要放宽或补充：

| 文件                                                                                                                                  | 和普通 `.ts` 文件的区别                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.js`                                                                                                                                 | 没有 TypeScript 规则                                                                                                                                                              |
| `.vue`                                                                                                                                | 命名规范（`naming-convention`）不检查；允许 `export default`                                                                                                                      |
| 页面：`src/pages/`、`src/views/` 下不在 `components/` 里的 `.vue`                                                                     | 父路由要写 `<RouterView>`（[见下](#vue-pages)）                                                                                                                                   |
| `.jsx` / `.tsx`                                                                                                                       | `react: true` 时开启 React 规则                                                                                                                                                   |
| 测试：`*.test.*`、`*.spec.*`、`__tests__/`                                                                                            | 开启 Vitest 规则；回调嵌套放宽到 5 层（describe → it → 回调本来就有 3 层）                                                                                                        |
| `.d.ts`                                                                                                                               | 不检查受限语法（如 `export default`）、重复 import、未使用的变量；属性名不查格式（描述的是别处定好的东西，如后端字段 `base_url`、环境变量 `VITE_apiUrl`），接口名、类型名照常检查 |
| 运行在 Node 上的文件：`*.config.*`、`.dependency-cruiser.*`、`scripts/`、`.cjs`、VitePress 的配置、数据加载器和动态路由的 `*.paths.*` | 有 Node 全局变量；允许 `export default`（工具的配置文件需要默认导出）；相对导入要写明后缀（[见下](#node-extensions)）                                                             |
| `stylelint.config.*`                                                                                                                  | 允许写 `null`（Stylelint 关闭规则的原生写法）                                                                                                                                     |
| `scripts/`                                                                                                                            | 允许 `console`                                                                                                                                                                    |
| `.cjs`                                                                                                                                | 允许 `require`                                                                                                                                                                    |

### 由 Node 直接运行的文件写明导入后缀 {#node-extensions}

`import/extensions`：Node 的 ESM 不会补全后缀，`import { x } from './utils'` 交给打包工具能用，交给 Node 运行就报找不到模块。所以 Node 直接运行的文件（上表那一行）要求相对导入写明后缀，`.ts` 文件写 `./utils.ts`：

- 写 `.ts` 后缀要 tsconfig 开 `allowImportingTsExtensions`，`@ruleo/ts-config` 的 `node.json` 已经开了；Vite、VitePress、jiti 加载配置文件时也认这个后缀
- 包名（`node:path`、`eslint`）不检查；`import type` 运行时会被擦除，也不检查
- 源码同样由 Node 直接运行的包（仓库里不构建、靠 Node 的类型擦除运行），在选项里写上这些文件：

```ts
defineConfig({
  tsconfigRootDir: import.meta.dirname,
  requireImportExtensions: ['src/**', 'test/**'],
})
```

要交给打包工具的源码（应用、只在浏览器里用的包）不要加：那里的导入按打包工具的习惯不写后缀。

## Vue 文件 {#vue}

`.vue` 文件由 Vue 官方的 `@vue/eslint-config-typescript` 解析（create-vue 模板也用它），`<script>` 部分交给 TypeScript 解析器。所以：

- `<script>` 必须写 `lang="ts"` 或 `lang="tsx"`；`<style>` 的 `lang` 只能是 `scss` 或 `css`，不写也可以（`vue/block-lang` 检查）
- 必须用 `<script setup>` 或 Composition API（`vue/component-api-style` 检查）
- `<template>` 里的规则只能由 ESLint 执行，oxlint 只检查 `<script>` 部分
- vue-router 全局注册的 `<RouterLink>`、`<RouterView>` 不用 import（`vue/no-undef-components` 放行了它们）；约定式路由生成的类型文件 `route-map.d.ts` / `typed-router.d.ts` 默认不检查

### 约定式路由的父路由 {#vue-pages}

`ruleo/router-view-in-parent-route`：页面目录里 `users.vue` 和 `users/` 同时存在时，vue-router 把 `users.vue` 当成父路由，`users/` 下的页面渲染在它的 `<RouterView>` 里。父路由里没写 `<RouterView>`，`/users/1` 这样的子页面打开是空白，不报错，类型检查也能过：

```
users.vue 旁边有同名目录 users/，约定式路由把 users.vue 当成 users/ 下页面的父路由，子页面渲染在它的 <RouterView> 里，现在打开是空白。它是这些页面共用的布局，就在模板里加上 <RouterView />；它只是 /users 这一个页面，就挪成 users/index.vue
```

`users/` 里只有 `components/` 时不算有子路由（约定是用路由插件的 `exclude` 把 `components/` 排除出路由）。只检查 `src/pages/`、`src/views/` 下的 `.vue`，和[依赖检查的页面约定](/reference/depcheck/vue#vue)一致。

### 组件目录 {#vue-components}

`ruleo/component-directory`：组件是一个目录，目录名就是组件名，根组件是里面的 `index.vue`。所有组件一个样子，拆出来的部分和测试都有地方放：

```
src/components/
  UserCard/
    index.vue        根组件
    Header.vue       拆出来的部分，可以没有
    __tests__/
```

| 写法                                                | 报错                                      |
| --------------------------------------------------- | ----------------------------------------- |
| `components/UserCard.vue`                           | `把 UserCard.vue 挪成 UserCard/index.vue` |
| `components/UserCard/` 里有 `.vue` 没有 `index.vue` | `在 UserCard/ 里加上根组件 index.vue`     |
| `components/userCard/index.vue`                     | `把目录 userCard/ 改名成 UserCard/`       |

目录里除了 `index.vue` 放什么不限制。检查 `src/` 下所有 `components/` 里的 `.vue`，包括页面旁边的；不在 `src/` 里的不管。

引用时要写全 `@/components/UserCard/index.vue`：Vite 和 TypeScript 都不会自动补上 `index.vue`。文件都叫 `index.vue`，Vue 的警告里组件名会显示成 `<Index>`，可以在组件里写 `defineOptions({ name: 'UserCard' })`，用生成器新建的组件已经写好。

## 测试放在哪 {#tests-directory}

`ruleo/tests-directory`：`src/` 里的测试放进源文件旁边的 `__tests__/`，不和源文件平铺：

```
把 http.test.ts 挪到旁边的 __tests__/http.test.ts：src/ 里的测试不和源文件平铺在一起。挪完把里面的 ./ 导入改成 ../
```

包自己的 `test/` 目录不在 `src/` 里，不受影响。目录名的检查（`unicorn/filename-case`）放行了 `__tests__`，里面的文件名照常检查。
