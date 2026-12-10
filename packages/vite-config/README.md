# @ruleo/vite-config

共享的 Vite 约定，做成两个插件：`conventions()` 把本仓库的约定应用到项目上（路径别名读 tsconfig、环境变量带类型、注入构建元数据、按语言目录生成多语言图片、旧 chunk 加载失败时自动刷新，以及按需开启的 legacy / 压缩 / 体积分析 / Vue 约定式路由），`testing()` 给 Vitest 补上约定的默认值。两个插件都只补缺省值，不覆盖你写的配置；违反约定时直接报错，报错第一行写明怎么改。

本文只是速查。完整的文档在文档站的「构建配置」，源文件在仓库的 [`docs/guide/vite/`](../../docs/guide/vite/index.md)，本地用 `pnpm docs:dev` 查看。

## 使用

```sh
pnpm add -D @ruleo/vite-config vite vitest jsdom
```

```ts
// vite.config.ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [react(), conventions(), testing()],
})
```

`__APP_METADATA__` 的类型：在应用 tsconfig 的 `compilerOptions.types` 里加 `"@ruleo/vite-config/client"`。

## 选项

| 选项          | 默认 | 作用                                                                                                                                                   |
| ------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paths`       | 开启 | `resolve.tsconfigPaths`，拦下与 tsconfig `paths` 重复的 `resolve.alias`、Vue 项目 include 漏写 `.vue`                                                  |
| `env`         | 开启 | 值解析成布尔值 / 数字 / JSON，生成 `src/environment.d.ts`                                                                                              |
| `metadata`    | 开启 | 注入 `__APP_METADATA__`（version、buildTime、commit）                                                                                                  |
| `i18nImages`  | 开启 | 扫描 `src/assets/i18n/<语言>/`，生成 `src/i18n-images.css`（`bg-i18n-*`）和 `src/i18n-images.ts`，没有目录时不做事                                     |
| `chunkReload` | 开启 | 发版后旧 chunk 加载失败时自动刷新（往 index.html 注入内联脚本，只在 build 时生效）                                                                     |
| `legacy`      | 关闭 | @vitejs/plugin-legacy，只在 build 时生效                                                                                                               |
| `compression` | 关闭 | vite-plugin-compression2，只在 build 时生效                                                                                                            |
| `analyze`     | 关闭 | rollup-plugin-visualizer，报告在 `node_modules/.cache/analyze/`                                                                                        |
| `fileRoutes`  | 关闭 | vue-router 5 的约定式路由（`vue-router/vite`，要求项目装了 vue-router 5），排除 `components/`，路由名大驼峰（重名报错），类型写到 `src/route-map.d.ts` |

`false` 关闭，`true` 用默认值开启，对象传给对应插件（`env` 只有 `dts` 一个选项；`i18nImages` 有 `defaultLang`（默认 `zh`）、`dir`、`css`、`ts`）。`testing()` 没有选项，改默认值直接写原生的 `test` 字段。

`chunkReload` 的做法来自 [Vite 官方文档](https://cn.vite.dev/guide/build#load-error-handling)，部署时 `index.html` 要配 `Cache-Control: no-cache`。
