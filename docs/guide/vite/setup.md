# 接入 Vite

这一页给已有的 Vite 项目接入 `@ruleo/vite-config`。新建项目不用照这页做：用 `create-ruleo` [创建的项目](../getting-started) 已经配好了。要一次接入全部共享配置，见 [接入已有项目](../existing-project)。

## 1. 安装 {#install}

```sh
pnpm add -D @ruleo/vite-config vite vitest jsdom @testing-library/jest-dom
```

`vite` 要 8.x。`vitest`、`jsdom`、`@testing-library/jest-dom` 只在跑测试时需要：不用 Vitest 的项目不装它们，`conventions()` 照常工作。

## 2. 改 `vite.config.ts` {#config}

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  plugins: [vue(), conventions()],
})
```

React 项目把 `vue()` 换成 `@vitejs/plugin-react` 的 `react()`。第一行让 `test` 字段有类型；不用 Vitest 的项目不写这一行（写了而没装 Vitest，类型检查会报错），见 [test 字段的类型](/reference/vite/conventions#testing-types)。

原来手写的这些内容，`conventions()` 已经提供：

- `resolve.alias: { '@': ... }`：**必须删掉**，别名只在 tsconfig 的 `paths` 里写
- 手写的 `ImportMetaEnv` 类型（如 `env.d.ts` 里）：删掉，改用自动生成的 `src/environment.d.ts`
- `test: { environment: 'jsdom', globals: true }`：可以删掉，和默认值一样
- `vitest.config.ts`：删掉，`test` 字段写进 `vite.config.ts`。它会让 Vitest 不再读 `vite.config.ts`，约定在测试里失效
- `plugins` 里的 `legacy()` 等：改成 `conventions({ legacy: { ... } })`，不能两处都写

其余配置照常写在 `vite.config.ts` 里，你写的优先。

## 3. 路径别名写在 tsconfig 里 {#paths}

```json
{
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src", "src/**/*.vue"]
}
```

- `paths` 写相对路径 `./src/*`，不写 `baseUrl`（TypeScript 6 已废弃）
- Vue 项目的 `include` 要带上 `src/**/*.vue`，否则启动时会 [报错](./fixing#vue-include)。React 项目写 `["src"]` 就够了

::: details tsconfig 用了 references（如 create-vue 的结构）
`paths` 和 `include` 写在 `references` 引用的那个文件里（如 `tsconfig.app.json`）即可，检查别名时会读到它。
:::

## 4. 在 tsconfig 里加上类型 {#types}

```json
{
  "compilerOptions": {
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]
  }
}
```

- `vite/client`：`import.meta.env`、静态资源导入的类型
- `vitest/globals`：测试里直接写的 `describe`、`it`、`expect`
- `@ruleo/vite-config/client`：`__APP_METADATA__`

写 `types` 会整个替换从共享 tsconfig 继承来的列表，所以三项都要写全。

::: details 不要在 `src/` 里改用三斜线指令
用 `/// <reference types="@ruleo/vite-config/client" />` 代替 `types` 里的这一项时，依赖检查解析不了这种只有类型的引用，会报 `not-to-unresolvable`。
:::

## 5. 新建测试的 setup 文件 {#setup-file}

`conventions()` 默认在每个测试文件之前加载它（`testing` 选项）：

```ts
// src/test-setup.ts
import '@testing-library/jest-dom/vitest'
```

不需要 setup 时不要留一个空文件，空文件过不了 lint。在 `vite.config.ts` 里写 `test: { setupFiles: [] }`，写法见 [conventions() 选项：testing](/reference/vite/conventions#testing-options)。

## 6. 加上 `test` 脚本，跑一遍 {#verify}

在 `package.json` 的 `scripts` 里加上 `"test": "vitest run"`。不写 `run` 时，Vitest 跑完不退出，停在监听模式。

```sh
pnpm dev     # 项目里有 VITE_ 开头的环境变量时，生成 src/environment.d.ts
pnpm build
pnpm test
```

都通过后，把生成的 `src/environment.d.ts` 一起提交。

## 下一步 {#next}

- 报 `ConventionsError`：[处理 Vite 报错](./fixing)
- 想关掉或调整某个约定：[conventions() 选项](/reference/vite/conventions)
- 其余工具还没接：[接入已有项目](../existing-project)
