# @ruleo/vite-config

共享的 Vite 约定，做成一个插件 `conventions()`：把本仓库的约定应用到项目上（路径别名读 tsconfig、环境变量带类型、注入构建元数据、按语言目录生成多语言图片、旧 chunk 加载失败时自动刷新、给 Vitest 补上默认值，以及按需开启的 legacy / 压缩 / 体积分析 / Vue 约定式路由）。只补缺省值，不覆盖你写的配置；违反约定时直接报错，报错第一行写明怎么改。

本文只是速查。完整的文档在文档站的「Vite」，源文件在仓库的 [`docs/guide/vite/`](https://github.com/yue1123/ruleo/blob/main/docs/guide/vite/index.md)，本地用 `pnpm docs:dev` 查看。

## 使用

```sh
pnpm add -D @ruleo/vite-config vite vitest jsdom
```

```ts
// vite.config.ts
/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  plugins: [react(), conventions()],
})
```

第一行给 `test` 字段带上类型（Vitest 官方写法），本包的类型声明里不带 Vitest；不用 Vitest 的项目不写这一行，也不用装 `vitest`、`jsdom`。测试配置写在 `vite.config.ts` 里，不要另建 `vitest.config.ts`（它会让 Vitest 不读 `vite.config.ts`，约定在测试里失效）。

`__APP_METADATA__` 的类型：在应用 tsconfig 的 `compilerOptions.types` 里加 `"@ruleo/vite-config/client"`。

## 选项

| 选项          | 默认 | 作用                                                                                                                                                   |
| ------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paths`       | 开启 | `resolve.tsconfigPaths`，拦下与 tsconfig `paths` 重复的 `resolve.alias`、Vue 项目 include 漏写 `.vue`                                                  |
| `env`         | 开启 | 值解析成布尔值 / 数字 / JSON，生成 `src/environment.d.ts`                                                                                              |
| `metadata`    | 开启 | 注入 `__APP_METADATA__`（version、buildTime、commit）                                                                                                  |
| `i18nImages`  | 开启 | 扫描 `src/assets/i18n/<语言>/`，生成 `src/i18n-images.css`（`bg-i18n-*`）和 `src/i18n-images.ts`，没有目录时不做事                                     |
| `chunkReload` | 开启 | 发版后旧 chunk 加载失败时自动刷新（往 index.html 注入内联脚本，只在 build 时生效）                                                                     |
| `testing`     | 开启 | Vitest 默认值：jsdom、globals、`src/**/*.test.{ts,tsx}`、setup 文件 `./src/test-setup.ts`（跑测试时不存在就报错）；只接受 `true` / `false`             |
| `legacy`      | 关闭 | @vitejs/plugin-legacy，只在 build 时生效                                                                                                               |
| `compression` | 关闭 | vite-plugin-compression2，只在 build 时生效                                                                                                            |
| `analyze`     | 关闭 | rollup-plugin-visualizer，报告在 `node_modules/.cache/analyze/`                                                                                        |
| `fileRoutes`  | 关闭 | vue-router 5 的约定式路由（`vue-router/vite`，要求项目装了 vue-router 5），排除 `components/`，路由名大驼峰（重名报错），类型写到 `src/route-map.d.ts` |

`false` 关闭，`true` 用默认值开启，对象传给对应插件（`env` 只有 `dts` 一个选项；`i18nImages` 有 `defaultLang`（默认 `zh`）、`dir`、`css`、`ts`）。`testing` 没有子选项，改默认值直接写原生的 `test` 字段。

跑测试时不改写生成的文件（`environment.d.ts`、`route-map.d.ts`、多语言图片），过期了就报错，运行 `pnpm build` 更新。

测试里要上传 `FormData`、在 MSW 里读 `request.formData()` 时，在 `src/test-setup.ts` 里加一行 `import '@ruleo/vite-config/jsdom-form-data'`。

`chunkReload` 的做法来自 [Vite 官方文档](https://cn.vite.dev/guide/build#load-error-handling)，部署时 `index.html` 要配 `Cache-Control: no-cache`。
