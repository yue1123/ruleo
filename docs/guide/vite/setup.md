# 接入 Vite

以一个 Vite 8 + React 的项目为例，Vue 项目把框架插件换成 `@vitejs/plugin-vue` 即可。

## 1. 安装

```sh
pnpm add -D @ruleo/vite-config vite vitest jsdom
```

- `vite` 需要 8.x：别名用的是 Vite 8 原生的 `resolve.tsconfigPaths`
- `vitest`、`jsdom` 只在用 `testing()` 时需要。`testing()` 默认的测试环境是 jsdom，本包没有替你安装它

旧浏览器兼容、预压缩、体积分析用到的插件已经包含在本包的依赖里，开启对应选项即可，不需要另外安装。

## 2. 改 `vite.config.ts`

```ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [react(), conventions(), testing()],
})
```

原来配置里的这些内容可以删掉，`conventions()` 和 `testing()` 已经提供：

| 原来手写的                                      | 现在                                                  |
| ----------------------------------------------- | ----------------------------------------------------- |
| `resolve.alias: { '@': ... }`                   | **必须删掉**，别名只在 tsconfig 的 `paths` 里写       |
| 手写的 `ImportMetaEnv` 类型                     | 删掉，改为自动生成的 `src/environment.d.ts`           |
| `test: { environment: 'jsdom', globals: true }` | 可以删掉，和默认值一样                                |
| 手动 `plugins` 里的 `legacy()` 等               | 改成 `conventions({ legacy: { ... } })`，不能两处都写 |

和默认值不一样的配置照常写在 `vite.config.ts` 里，例如 `test: { include: ['tests/**/*.test.ts'] }`。

## 3. 路径别名写在 tsconfig 里

```jsonc
// tsconfig.json（或 references 引用的 tsconfig.app.json）
{
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
  },
}
```

不要写 `baseUrl`（TypeScript 6 已废弃），`paths` 用相对路径 `./src/*`。

## 4. 在 tsconfig 里加上类型 {#types}

```json
{
  "compilerOptions": {
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]
  }
}
```

- `vite/client`：`import.meta.env`、静态资源导入等 Vite 的类型
- `vitest/globals`：`testing()` 开启了 globals，测试里直接写 `it`、`expect`
- `@ruleo/vite-config/client`：`__APP_METADATA__` 的类型

写 `types` 会替换从共享 tsconfig 继承来的列表，所以三项都要写全。不要改成在 `src/` 里写 `/// <reference types="@ruleo/vite-config/client" />`：依赖检查解析不了这种只有类型的引用，会报 `not-to-unresolvable`。

## 5. 新建测试的 setup 文件

```ts
// src/test-setup.ts
import '@testing-library/jest-dom/vitest'
```

不需要任何 setup 时可以是空文件，或者在 `vite.config.ts` 里写 `test: { setupFiles: [] }`。缺少这个文件时，跑测试会直接报错（见 [测试配置](/reference/vite/testing)）。

## 6. 跑一遍

```sh
pnpm dev     # 启动后生成 src/environment.d.ts（项目里有带 VITE_ 前缀的变量时）
pnpm build
pnpm test
```

确认没问题后，把生成的 `src/environment.d.ts` 一起提交。它是环境变量的类型，详见 [约定详解](/reference/vite/conventions#env)。
