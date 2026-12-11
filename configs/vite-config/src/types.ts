/**
 * conventions() 的选项类型。每个功能的子选项类型定义在各自的插件目录里。
 */

import type { I18nImagesOptions } from './features/i18n-images/index.ts'
import type { FileRoutesOptions } from './features/file-routes/index.ts'
import type { EnvironmentOptions } from './features/environment/index.ts'
import type {
  LegacyOptions,
  AnalyzeOptions,
  CompressionOptions,
} from './features/third-party/index.ts'

/** `false` 关闭，`true` 用默认选项开启，写对象则开启并覆盖默认选项（浅合并） */
export type Feature<T> = boolean | T

export interface ConventionsOptions {
  /**
   * 路径别名只在 tsconfig 的 `paths` 里写：打开 Vite 原生的 `resolve.tsconfigPaths`，
   * 并拦下与 `paths` 重复的 `resolve.alias`。
   * @default true
   */
  paths?: boolean
  /**
   * 环境变量解析成布尔值、数字、JSON，并根据要提交的 `.env*` 文件生成
   * `ImportMetaEnv` 的类型（默认写到 `src/environment.d.ts`，dev 和 build 时更新）。
   * @default true
   */
  env?: Feature<EnvironmentOptions>
  /**
   * 注入全局常量 `__APP_METADATA__`（版本号、构建时间、git commit），
   * 类型在 `@ruleo/vite-config/client`。
   * @default true
   */
  metadata?: boolean
  /**
   * 多语言图片：扫描 `src/assets/i18n/<语言>/` 下的图片，生成 `src/i18n-images.css`
   * （背景图类名 `bg-i18n-<名字>`，按 `<html lang>` 切换）和 `src/i18n-images.ts`（`<img>` 用的 `i18nImage()`），
   * dev 和 build 时更新。目录不存在时什么都不做；默认语言 `defaultLang` 默认是 `zh`。
   * @default true
   */
  i18nImages?: Feature<I18nImagesOptions>
  /**
   * 旧 chunk 加载失败时自动刷新页面：发版后旧文件被删，还开着旧页面的用户切换路由会白屏。
   * 构建时往 index.html 注入一段内联脚本，监听 `vite:preloadError`，刷新出来的页面加载完 10 秒内再失败就不再刷新，只在 build 时生效。
   * 部署时 index.html 要配 `Cache-Control: no-cache`；不允许内联脚本的 CSP 下要放行（用 nonce 时配 `html.cspNonce`）或关掉。
   * @see https://cn.vite.dev/guide/build#load-error-handling
   * @default true
   */
  chunkReload?: boolean
  /**
   * Vitest 的默认值：`environment: 'jsdom'`、`globals: true`、只运行 `src` 下的 `*.test.{ts,tsx}`、
   * 每个测试文件之前加载 `./src/test-setup.ts`（跑测试时文件不存在直接报错）。
   * 只补 `test` 字段里没写的项，要改哪项直接写原生的 `test` 字段；`test` 字段的类型由 vite.config.ts
   * 开头引用 `vitest/config` 的三斜线指令带上（Vitest 官方写法）。dev / build 时只是多一个用不到的 `test` 字段。
   * @default true
   */
  testing?: boolean
  /**
   * @vitejs/plugin-legacy，只在 build 时生效。是否需要兼容旧浏览器取决于项目，所以默认关闭。
   * @default false
   */
  legacy?: Feature<LegacyOptions>
  /**
   * vite-plugin-compression2：构建时额外产出 .gz / .br，只在 build 时生效。
   * 服务器是否直接读取预压缩文件取决于部署，所以默认关闭。
   * @default false
   */
  compression?: Feature<CompressionOptions>
  /**
   * rollup-plugin-visualizer：构建时生成体积分析报告，只在 build 时生效，
   * 默认写到 `node_modules/.cache/analyze/stats.html`，不自动打开浏览器。
   * 临时开启可以写成 `analyze: process.env.ANALYZE === '1'`。
   * @default false
   */
  analyze?: Feature<AnalyzeOptions>
  /**
   * vue-router 的约定式路由（`vue-router/vite`）：按 `src/pages/` 的目录结构生成路由，
   * 页面旁边的 `components/` 不生成路由，路由类型写到 `src/route-map.d.ts`。
   * 需要项目装了 vue-router 5，React 等项目用不到，所以默认关闭。
   * @default false
   */
  fileRoutes?: Feature<FileRoutesOptions>
}

export type ConventionName = keyof ConventionsOptions

export type { I18nImagesOptions } from './features/i18n-images/index.ts'
export type { FileRoutesOptions } from './features/file-routes/index.ts'
export type { EnvironmentOptions } from './features/environment/index.ts'
export type {
  LegacyOptions,
  AnalyzeOptions,
  CompressionOptions,
} from './features/third-party/index.ts'
