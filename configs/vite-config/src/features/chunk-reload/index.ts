/**
 * 发版后旧 chunk 被删，还开着旧页面的用户切换路由时动态 import 失败、白屏。
 * 构建时往 index.html 的 `<head>` 注入一段内联脚本，失败时自动刷新一次页面（逻辑见 `script.ts`）。
 *
 * 只在 build 时生效：dev 时文件随时可取，不存在旧 chunk。
 *
 * 位置用 Vite 原生的 `injectTo: 'head'`，`order: 'pre'` 时插在源 HTML 的 `</head>` 前：
 * - 在 `<meta charset>` 和 CSP 的 `<meta http-equiv>` 之后：不把 charset 往后推，也受项目 CSP 约束
 * - 在 Vite 之后注入的样式表和入口脚本之前：放在样式表后面的内联脚本要等样式表下载完才执行，会阻塞解析
 * - `vite:preloadError` 只由打包后的模块代码派发，模块脚本都是延迟执行的，所以内联脚本总是先注册好监听
 * 配了 `html.cspNonce` 时 Vite 最后给 HTML 里所有脚本加 nonce，这段也会带上。
 */

import type { Plugin } from 'vite'

import { CHUNK_RELOAD_SCRIPT } from './script.ts'

export function chunkReloadPlugin(): Plugin {
  return {
    name: 'ruleo:chunk-reload',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return [{ tag: 'script', children: CHUNK_RELOAD_SCRIPT, injectTo: 'head' }]
      },
    },
  }
}
