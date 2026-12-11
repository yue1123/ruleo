/**
 * 多语言图片：扫描按语言分目录的图片（默认 `src/assets/i18n/<语言>/<名字>.png`），生成两个要提交的文件：
 * CSS（默认 `src/i18n-images.css`，变量 + 工具类 `bg-i18n-<名字>`）和 TS（默认 `src/i18n-images.ts`，`i18nImage(名字, 语言)`）。
 * 内容见 `render.ts`。
 *
 * 为什么生成真实文件而不是虚拟模块：Tailwind 只认 CSS 入口引入的文件，ESLint 的类名检查、tsc 也只读磁盘上的文件；
 * 为什么不能在 CSS 里按语言拼路径：`url()` 里不能用 `var()`，类名也不能拼接。
 *
 * dev 启动和 build 时各生成一次；dev 运行中监听图片目录，增删图片、改名、增删语言目录后重新生成，
 * 写出的文件由 Vite 照常热更新。监听中出错不中断 dev：打印出来并显示在浏览器的错误浮层上，改好后自动恢复。
 */

import type { Plugin } from 'vite'

import path from 'node:path'

import type { I18nImagesOptions } from './options.ts'

import { generateI18nImages } from './generate.ts'
import { PLUGIN_NAME, resolveI18nImagesOptions } from './options.ts'
import { WATCH_DELAY, insideDirectory, createRegenerate } from './watch.ts'

export type { I18nImagesOptions } from './options.ts'

export function i18nImagesPlugin(options: I18nImagesOptions): Plugin {
  const resolved = resolveI18nImagesOptions(options)
  return {
    name: PLUGIN_NAME,
    configResolved(config) {
      const { warning } = generateI18nImages(config.root, resolved)
      if (warning !== undefined) config.logger.warn(warning)
    },
    configureServer(server) {
      const directory = path.resolve(server.config.root, resolved.dir)
      // 在项目根目录里的目录 Vite 已经在监听，add 只是为了 dir 指到根目录外的情况；目录还不存在时也能等它被创建
      server.watcher.add(directory)
      const isInside = insideDirectory(directory)
      const regenerate = createRegenerate(server, resolved)
      let timer: ReturnType<typeof setTimeout> | undefined
      // 所有事件都听（change 也是：macOS 的文件事件会合并，新建的文件有时报成 change）；生成结果不变时不会写文件
      server.watcher.on('all', (_event, file) => {
        if (!isInside(file)) return
        clearTimeout(timer)
        timer = setTimeout(regenerate, WATCH_DELAY)
      })
      server.httpServer?.once('close', () => {
        clearTimeout(timer)
      })
    },
  }
}
