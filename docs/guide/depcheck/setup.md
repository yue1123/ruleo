# 接入依赖检查

按下面四步接入。文档按 pnpm 项目编写，没有适配其他包管理器。

monorepo 里每个应用单独接入：配置文件和脚本都放在**应用自己的目录**里，而不是仓库根目录。

## 1. 安装依赖 {#install}

```sh
pnpm add -D dependency-cruiser @ruleo/depcruise-config
```

- `dependency-cruiser` 是 peer 依赖，要求 Node `^22 || ^24 || >=26`，支持的 TypeScript 版本是 `<7`
- Vue 项目还需要 dependency-cruiser 能找到 `@vue/compiler-sfc` 才能读懂 `.vue` 文件。装了 `vue` 就会带上它，一般不用额外处理，第 4 步会确认这一点

## 2. 创建配置文件 {#config}

在应用的根目录（和 `package.json` 同一层）新建 `.dependency-cruiser.ts`：

```ts
import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({ framework: 'vue' })
```

React 项目写 `framework: 'react'`。下文的例子以 Vue 为主，React 项目把 `.vue` 换成 `.tsx`、`main.ts` 换成 `main.tsx` 即可。

有两处要按项目的实际情况确认。

**路径别名写在哪个 tsconfig 里。** 规则要通过 tsconfig 的 `paths` 才能把 `@/components/...` 解析成真实文件。默认读 `tsconfig.json`；用 create-vue 生成的项目，别名写在 `tsconfig.app.json` 里，要改成：

```ts
export default defineConfig({ framework: 'vue', tsConfig: 'tsconfig.app.json' })
```

**package.json 里有没有 `"type": "module"`。** 配置文件是 TypeScript 写的，由 Node 直接加载（需要 Node ≥ 22.18）。没写 `"type": "module"` 时也能运行，但每次都会多打一段 `MODULE_TYPELESS_PACKAGE_JSON` 警告。create-vue 生成的项目默认已经写了；不方便改 package.json 的话，把配置文件改名为 `.dependency-cruiser.mts`。

源码不在 `src/` 下时，用 `sourceDirectory` 指定，其他选项见 [定制规则](./customize)。

## 3. 添加脚本 {#scripts}

在同一个 `package.json` 里：

```json
{
  "scripts": {
    "depcheck": "depcruise src --config .dependency-cruiser.ts --output-type err-long"
  }
}
```

- `src` 是要检查的目录，和配置里的 `sourceDirectory` 保持一致
- `--output-type err-long` 会在每条报错下面带上「应该怎么改」的说明。只想看一行一条的简短列表时，用 `err`

在用 Turborepo 的 monorepo 里，把 `depcheck` 加进任务，就能在根目录一次检查所有应用：

```json
// turbo.json
{
  "tasks": {
    "depcheck": {}
  }
}
```

升级 `@ruleo/depcruise-config` 会改变 lockfile，Turborepo 会把外部依赖的版本算进缓存，规则变了缓存自然失效，不用额外配置。（本仓库内部通过 workspace 链接引用这个包，版本号不变，所以根目录的 `turbo.json` 另外把它的 `src/` 加进了 `inputs`。）

## 4. 确认生效 {#verify}

先确认 dependency-cruiser 能读懂 `.vue` 文件：

```sh
pnpm exec depcruise --info
```

输出里 `@vue/compiler-sfc` 那一行要是 ✔：

```
    ✔ @vue/compiler-sfc      >=3.0.0 <4.0.0      @vue/compiler-sfc@3.5.44
```

如果这一行开头是 `x`，`.vue` 文件里的引用会被**悄悄漏掉**，不会有任何报错，见 [常见问题](./faq#vue-not-checked)。

再故意写一处违规，看看能不能被拦下。新建 `src/components/Demo.vue`，在组件里直接调用 api：

```vue
<script setup lang="ts">
import { fetchUser } from '@/api/user'

const user = await fetchUser()
</script>
```

运行 `pnpm depcheck`，应该看到：

```
  error components-not-to-api: src/components/Demo.vue → src/api/user.ts
    components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用
    @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。


x 1 dependency violations (1 errors, 0 warnings). 12 modules, 12 dependencies cruised.
```

最后一行的模块数随项目不同。项目里如果还没有 `src/api/user.ts`，随便建一个导出 `fetchUser` 的文件即可。确认完删掉这些临时文件。

::: tip 老项目第一次接入
已有的代码第一次跑，可能会报出很多问题。不用一次改完：先把现有的问题记成「已知违规」，之后只拦新增的，见 [定制规则：现有代码一时改不完](./customize#baseline)。
:::

## 下一步

- 把 [处理报错](./fixing) 发给团队里写代码的人（和 agent）：它讲的是接入之后每天会遇到什么
- 想知道每条规则为什么这样要求：[Vue 预设](/reference/depcheck/vue)、[React 预设](/reference/depcheck/react)、[通用规则](/reference/depcheck/common)
- 想调整规则：[定制规则](./customize)
