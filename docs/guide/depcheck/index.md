# 依赖检查

`@ruleo/depcruise-config` 检查文件之间谁引用了谁：代码按层放，依赖只能从上往下。它还会查出循环依赖、没声明的包和没人用的文件。Vue 预设的 24 条规则都在包里，项目里只有一个文件。

## 项目里的配置 {#config}

::: code-group

```ts [.dependency-cruiser.ts]
// Vue 预设：分层依赖方向（router → pages → components → composables → stores → api → types / utils）、
// 禁止循环依赖、依赖卫生和 Vue 特有的约束。违规时 `pnpm depcheck` 的报错写明了应该怎么改

import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({
  framework: 'vue',
  // 请求层是本地包 packages/http：请求库（ky 等）只能在包里用，应用里只有 api 层能引用这个包
  httpPackage: 'packages/http',
})
```

:::

`create-ruleo` 生成的项目已经带上这个文件和 `depcheck` 脚本。已有的项目见 [接入依赖检查](./setup)。

- `framework: 'vue'`：唯一必填的选项。React 项目写 `'react'`，分层略有不同，见 [React 预设](/reference/depcheck/react)
- `httpPackage`：请求层是项目里的本地包 `packages/http`（见 [认识生成的项目：请求层](../project#http)），写上它的目录，请求只能经过它发出。请求封装放在 `src/` 里的项目不写
- 没写的选项都用默认值：检查 `src/`，`@/` 别名按 `tsconfig.json` 的 `paths` 解析
- `pnpm depcheck` 背后的工具是 [dependency-cruiser](https://github.com/sverweij/dependency-cruiser)，命令叫 `depcruise`

## 它检查什么 {#what}

lint 看一个文件内部写得对不对，依赖检查看文件之间的引用：

| 类别     | 例子                                                                 |
| -------- | -------------------------------------------------------------------- |
| 分层方向 | 组件引用了页面、`utils/` 引用了组件、组件里直接调用请求函数          |
| 循环依赖 | A 引用 B，B 又引用 A                                                 |
| 依赖卫生 | 用了 package.json 里没声明的包、路径解析不到、文件没有被任何地方用到 |

比如 `src/components/UserCard/index.vue` 里写了 `import { fetchUser } from '@/api/user'`，`pnpm depcheck` 会报：

```
  error components-not-to-api: src/components/UserCard/index.vue → src/api/user.ts
    components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用
    @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。
```

每条报错都写明了应该怎么改，人和 AI agent 都可以照着改。

### 分层 {#layers}

`src/` 下的代码按职责放进不同的目录。上面的层可以引用下面的层，反过来不行：

```mermaid
flowchart TD
  router[router/<br/>路由表] --> views[views/<br/>页面]
  views --> components[components/<br/>可复用的组件]
  components --> composables[composables/<br/>逻辑]
  composables --> stores[stores/<br/>Pinia]
  stores --> api[api/<br/>请求和数据转换]
  api --> base[types/ · utils/<br/>类型、纯函数]
  components -. 不能直接调用 .-x api
  class router,views ghHit
```

- 生成的项目里只有 `router/` 和 `views/`（图里高亮的两层），其余目录用到时自己建。目录名对上了，规则自动生效
- 有一处例外：**组件不能直接调用 `api/`**，要经过 `composables/` 或 `stores/`，组件只管展示
- `import type` 也算引用：类型放在哪一层，就属于哪一层
- 测试文件不受分层约束

每一层放什么、能引用谁，见 [Vue 预设](/reference/depcheck/vue#layers)。

::: info 为什么把分层写成检查
分层只写在文档里，就要靠人和 AI agent 自觉遵守。AI 写代码很快，但倾向于哪里方便就从哪里引用，时间一长目录还在，分层已经没了。写成检查后，越界的引用会被拦下。详见 [架构决策：应用分层](/design/decisions/layering)。
:::

## 它怎么运行 {#how}

```mermaid
flowchart LR
  run([pnpm depcheck]) --> parse[读完 src 下的文件<br/>包括 .vue 和 import type] --> deps[得到整个项目的<br/>依赖图] --> check[逐条检查规则] --> out[报错<br/>写明怎么改]
  class deps ghHit
```

规则是拿整个项目的依赖图去比对的，所以能查出循环依赖、没人用的文件这些 lint 查不了的问题。

依赖检查没有编辑器里的实时提示，`git commit` 时也不跑。它在 `pnpm verify` 和 CI 里运行，见 [日常开发流程](../workflow#matrix)。

::: info 为什么不做成 ESLint 规则
做成 ESLint 规则就能在编辑器里提示。我们实测过：检查并不更快，还要多装两个插件，而且有几处配错了不报错、只是悄悄不检查。详见 [架构决策：依赖检查](/design/decisions/depcheck)。
:::

## 日常使用 {#daily}

```sh
pnpm depcheck   # 只跑依赖检查
pnpm verify     # 完整检查，依赖检查是其中一项
```

通过时只有一行：

```
✔ no dependency violations found (7 modules, 8 dependencies cruised)
```

依赖检查没有自动修复，也不能在代码里用注释关掉规则。报错了就照着改；规则确实不合适时改配置。

## 下一步 {#next}

- 报错了：[处理依赖检查报错](./fixing)
- 想放过一个文件、关掉一条规则：[定制依赖检查规则](./customize)
- 遇到奇怪的情况：[依赖检查常见问题](./faq)
