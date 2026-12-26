# 处理依赖检查报错

依赖检查的每条报错都写明了应该怎么改。它只在 `pnpm depcheck`、`pnpm verify` 和 CI 里运行，编辑器里和提交时都不报，见 [日常开发流程](../workflow#matrix)。

## 读懂报错 {#read-output}

每条报错分三部分：

<figure class="gh-fig">
<div class="gh-term">
<div class="gh-part gh-part-1"><span>error components-not-to-api:</span><span>级别和规则名</span></div>
<div class="gh-part gh-part-2"><span>src/components/UserCard/index.vue → src/api/user.ts</span><span>谁引用了谁。箭头左边是要改的文件</span></div>
<div class="gh-part gh-part-3"><span>components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用 @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。</span><span>为什么不行、应该怎么改</span></div>
</div>
<figcaption><code>pnpm depcheck</code> 报出的一条错误。实际输出里，前两部分在同一行</figcaption>
</figure>

### 照着报错改 {#fix-example}

这条报错说，请求要封装进 `composables/`。新建一个 composable：

```ts
// src/composables/useUser.ts
import { fetchUser } from '@/api/user'

export function useUser(id: string) {
  return fetchUser(id)
}
```

组件改成引用它。报错指的是 `import` 那一行：

```vue
<!-- src/components/UserCard/index.vue -->
<script setup lang="ts">
import { useUser } from '@/composables/useUser'

const user = await useUser('1')
</script>
```

再跑一次 `pnpm depcheck`，这条 error 不再出现。

### error 和 warning {#severity}

只有 error 会让检查失败，warning 只是提醒。上面的例子改完后，`user.ts`、`useUser.ts`、`UserCard.vue` 还没被任何页面用到，各剩一条警告，最后一行是：

```
x 3 dependency violations (0 errors, 3 warnings). 10 modules, 10 dependencies cruised.
```

这一行也以 `x` 开头，但没有 error，检查算通过。

目前只有 `no-unused-files` 是 warning，因为它偶尔会误报。它的报错只有文件名，没有箭头：

```
  warn no-unused-files: src/components/OldBanner/index.vue
    从入口 main.ts（main.tsx）出发引用不到这个文件，多半是没用的代码：确认没用就删掉。经 import.meta.glob
    等方式加载的文件查不到引用，在 .dependency-cruiser.ts 的 rules 里用 exclude.to 排除，如 {
    'no-unused-files': { exclude: { to: ['^src/modules/'] } } }。
```

## 常见的几种报错 {#common}

| 规则                          | 通常的原因                                 | 怎么改                                                                     |
| ----------------------------- | ------------------------------------------ | -------------------------------------------------------------------------- |
| `components-not-to-api`       | 组件里直接调用了请求函数                   | 封装成 `composables/useXxx` 或 store 的 action                             |
| `views-only-in-router`        | 页面文件被 import 了                       | 页面拆出来的部分挪进旁边的 `components/`                                   |
| `views-not-to-other-views`    | 用了另一组页面目录里的文件                 | 共用的部分抽到 `src/components/` 等目录                                    |
| `composables-not-to-...`      | 逻辑里引用了组件或页面                     | 返回数据和方法，由组件负责渲染                                             |
| `http-client-only-in-api`     | 在 api 层以外直接用了 axios 等请求库       | 在 `api/` 里写请求函数，原来的地方调用它                                   |
| `http-package-only-in-api`    | 在 api 层以外引用了请求包（`@local/http`） | 从 `@/api/http` 拿（它导出了 `isRequestError` 等），或把请求挪进 `api/`    |
| `query-only-in-composables`   | 组件或 store 里直接用了 `useQuery`         | 封装成 `composables/useXxx`，组件调用它                                    |
| `not-to-mocks`                | 业务代码引用了 `src/mocks/`                | 从 `api/` 请求，开发时由 mock 拦截返回                                     |
| `mocks-only-dynamic-in-entry` | 入口文件静态 import 了 `src/mocks/`        | 放进 `if (import.meta.env.DEV)` 里改成动态 `import()`                      |
| `no-circular`                 | 两个文件互相引用                           | 把共同依赖的部分抽到更低的层                                               |
| `no-non-package-json`         | 用了没有声明的包                           | `pnpm add 包名`                                                            |
| `not-to-unresolvable`         | 路径写错、文件已被移动或删除，或包没有安装 | 改正路径；npm 包用 `pnpm add` 装上；虚拟模块 [加例外](./customize#exclude) |
| `not-to-dev-dep`              | 业务代码用了 devDependencies 里的包        | 挪到 `dependencies`，或只在测试里使用                                      |
| `no-unused-files`（警告）     | 文件没有被任何地方用到                     | 确认没用就删掉                                                             |

表里是 Vue 预设的规则名，分层规则形如 `<谁>-not-to-<不能引用的层>`。详细说明：前五条见 [Vue 预设](/reference/depcheck/vue)（React 项目见 [React 预设](/reference/depcheck/react)），其余见 [通用规则](/reference/depcheck/common)。

报错看起来不对时，见 [依赖检查常见问题](./faq#results)。

## 不能在代码里临时关掉 {#no-inline-disable}

依赖检查没有 `eslint-disable` 那样的注释：越层的引用一旦能用一行注释绕过，分层很快就没了。规则确实不适用时，改配置：

- **个别文件确实是例外**：[给规则加例外](./customize#exclude)
- **整条规则不适合你的项目**：[关闭或改级别](./customize#rules)
- **存量代码一时改不完**：[记成已知违规](./customize#baseline)，只拦新增的
