# 接入依赖检查

新建项目不用照这页做：用 [`create-ruleo` 创建](../getting-started) 的项目已经配好了。这一页给已有的项目用，一次接入全部工具见 [接入已有项目](../existing-project)。

## 1. 安装依赖 {#install}

```sh
pnpm add -D dependency-cruiser @ruleo/depcruise-config
```

- `dependency-cruiser` 是执行检查的工具，规则在 `@ruleo/depcruise-config` 里
- Node 要用 22（≥ 22.22.2）、24（≥ 24.15）或 26 以上：dependency-cruiser 不支持 23、25

## 2. 创建配置文件 {#config}

在项目根目录（和 `package.json` 同一层）新建 `.dependency-cruiser.ts`：

```ts
import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({ framework: 'vue' }) // React 项目写 'react'
```

路径别名要写在 `tsconfig.json` 的 `paths` 里，依赖检查靠它把 `@/components/...` 解析成真实文件。用 create-vue 生成的项目，别名写在 `tsconfig.app.json` 里，要指定它：

```ts
export default defineConfig({ framework: 'vue', tsConfig: 'tsconfig.app.json' })
```

源码不在 `src/` 下时用 `sourceDirectory` 指定，见 [全部选项](./customize#options)。

::: details 加载配置文件时的警告和报错

- **每次运行都多打一段 `MODULE_TYPELESS_PACKAGE_JSON` 警告**：检查结果不受影响。原因是 `package.json` 里没有 `"type": "module"`。加上它，或者把配置文件改名为 `.dependency-cruiser.mts`，脚本里的文件名跟着改
- **加载配置文件失败**：Node 版本太旧，不能直接加载 TypeScript 写的配置。换成上面第 1 步写的版本，装法见 [快速开始：准备](../getting-started#requirements)

:::

## 3. 添加脚本 {#scripts}

```json
{
  "scripts": {
    "depcheck": "depcruise src --config .dependency-cruiser.ts --output-type err-long"
  }
}
```

- `src` 是要检查的目录，和配置里的 `sourceDirectory` 保持一致
- `--output-type err-long` 会在每条报错下面带上应该怎么改。换成 `err` 就是一行一条的简短列表
- 把 `pnpm depcheck` 加进 `verify` 脚本和 CI：依赖检查不在编辑器里、也不在提交时运行，见 [接入已有项目](../existing-project#scripts)

::: details monorepo 里怎么放
配置文件和脚本放在每个应用自己的目录里，不放仓库根目录。

用 Turborepo 时，把 `depcheck` 加进任务，就能在根目录一次检查所有应用：

```json
// turbo.json
{
  "tasks": {
    "depcheck": {}
  }
}
```

不用为缓存额外配置：升级 `@ruleo/depcruise-config` 会改变 lockfile，turbo 的缓存跟着失效。
:::

## 4. 确认生效 {#verify}

Vue 项目先确认 dependency-cruiser 能读懂 `.vue` 文件：

```sh
pnpm exec depcruise --info
```

输出里 `@vue/compiler-sfc` 那一行开头要是 ✔：

```
    x vue-template-compiler  >=2.0.0 <3.0.0                 @vue/compiler-sfc@3.5.46
    ✔ @vue/compiler-sfc      >=3.0.0 <4.0.0                 @vue/compiler-sfc@3.5.46
```

上面一行是 Vue 2 的编译器，显示 `x` 是正常的。`@vue/compiler-sfc` 这一行如果是 `x`，`.vue` 文件里的引用会被**悄悄漏掉**，不会有任何报错，见 [依赖检查常见问题](./faq#vue-not-checked)。

再故意写一处违规，看能不能拦下。新建 `src/components/Demo/index.vue`（React 项目是 `src/components/Demo.tsx`），在组件里直接调用 api：

```vue
<script setup lang="ts">
import { fetchUser } from '@/api/user'

const user = await fetchUser()
</script>

<template>
  <p>{{ user }}</p>
</template>
```

项目里还没有 `src/api/user.ts` 的话，随便建一个导出 `fetchUser` 的文件。运行 `pnpm depcheck`，输出里应该有这一条：

```
  error components-not-to-api: src/components/Demo/index.vue → src/api/user.ts
    components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用
    @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。
```

这些临时文件还没被任何地方用到，所以多半还会有几条 `no-unused-files` 警告。确认完把它们删掉。

::: tip 老项目第一次接入
已有的代码第一次跑，可能会报出很多问题。不用一次改完：先把现有的问题记成已知违规，之后只拦新增的，见 [现有代码一时改不完](./customize#baseline)。
:::

## 下一步 {#next}

- 日常会遇到的报错怎么改：[处理依赖检查报错](./fixing)
- 想调整规则：[定制依赖检查规则](./customize)
- 每条规则为什么这样要求：[Vue 预设](/reference/depcheck/vue)、[React 预设](/reference/depcheck/react)
