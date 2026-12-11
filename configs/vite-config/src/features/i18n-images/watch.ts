/**
 * dev 运行中监听图片目录用到的工具：判断事件是不是发生在图片目录里、出错时不中断 dev 的重新生成。
 */

import type { ViteDevServer } from 'vite'

import path from 'node:path'
import { existsSync, realpathSync } from 'node:fs'

import type { ResolvedI18nImagesOptions } from './options.ts'

import { PLUGIN_NAME } from './options.ts'
import { generateI18nImages } from './generate.ts'

/** 连续的文件事件（一次拖进多张图、移动整个目录）合成一次生成 */
export const WATCH_DELAY = 50

const LOG_PREFIX = `[${PLUGIN_NAME}]`

/** 真实路径（解析符号链接）；路径还不存在时解析最近的已存在的上级目录，再接上剩下的部分 */
function realpathOf(file: string): string {
  let existing = file
  while (!existsSync(existing) && path.dirname(existing) !== existing)
    existing = path.dirname(existing)
  return path.join(realpathSync(existing), path.relative(existing, file))
}

/**
 * 判断文件是否在 `directory` 里。监听事件给出的可能是真实路径（macOS 的 /var 实际是 /private/var，
 * 项目或图片目录也可能是符号链接）：两种写法都认。事件里的路径不能反过来求真实路径：unlink 时文件已经不在了
 */
export function insideDirectory(directory: string): (file: string) => boolean {
  const directories = [directory, realpathOf(directory)]
  return (file) =>
    directories.some((parent) => {
      const relative = path.relative(parent, file)
      return !relative.startsWith('..') && !path.isAbsolute(relative)
    })
}

/**
 * 重新生成一次（改图片内容不影响生成结果，不会写文件，图片本身交给 Vite 的热更新）。
 * 出错时不抛出（会让 dev server 退出），打印并推到浏览器的错误浮层；改好后生成的文件变了由热更新关掉浮层，没变时刷新一次页面
 */
export function createRegenerate(
  server: ViteDevServer,
  options: ResolvedI18nImagesOptions,
): () => void {
  const { root, logger } = server.config
  const { hot } = server.environments.client
  /** 上一次生成出错了：浏览器上还显示着错误浮层 */
  let hasFailed = false
  return () => {
    try {
      const { written, warning } = generateI18nImages(root, options)
      // 从出错中恢复、生成结果又和出错前一样时不会写文件，也就没有热更新替浏览器关掉浮层：刷新一次页面
      if (hasFailed && written.length === 0) hot.send({ type: 'full-reload' })
      hasFailed = false
      // 缺图的警告只在生成结果变了时打印：改一张图的内容不会重复刷出同样的警告
      if (written.length === 0) return
      logger.info(`${LOG_PREFIX} 图片有增删，已更新 ${written.join('、')}`, { timestamp: true })
      if (warning !== undefined) logger.warn(warning, { timestamp: true })
    } catch (error) {
      hasFailed = true
      const message = error instanceof Error ? error.message : String(error)
      logger.error(`${LOG_PREFIX} ${message}`, { timestamp: true })
      hot.send({ type: 'error', err: { message, stack: '', plugin: PLUGIN_NAME } })
    }
  }
}
