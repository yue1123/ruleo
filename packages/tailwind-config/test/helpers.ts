/**
 * 用真实的 Tailwind 编译器生成 CSS：传入类名，返回 utilities 层的输出。
 * 只引入 theme 和 utilities，不引入 preflight，输出里只有要检查的部分。
 * 编译后再经过 optimize（Lightning CSS）：和 Tailwind 的 Vite / PostCSS 插件一样展开嵌套，
 * 检查的是使用方实际拿到的 CSS（`:after` 单冒号、双引号都是它改写的）。
 */

import { fileURLToPath } from 'node:url'
import { compile, optimize } from '@tailwindcss/node'

export const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

/** 引入本包源码的入口 CSS；`entry` 换成包名时用于检查发布产物 */
export function entryCss(entry = './src/index.css'): string {
  return `@import "tailwindcss/theme";\n@import "tailwindcss/utilities";\n@import "${entry}";\n`
}

export async function build(
  candidates: string[],
  options: { base?: string; entry?: string } = {},
): Promise<string> {
  const compiler = await compile(entryCss(options.entry), {
    base: options.base ?? PKG_ROOT,
    onDependency: () => {},
  })
  return utilitiesOnly(optimize(compiler.build(candidates)).code)
}

/** 去掉版权注释和 :root 里的主题变量（没用到主题变量时没有这一块），只留工具类生成的规则 */
function utilitiesOnly(css: string): string {
  return css
    .replace(/^\/\*![^*]*\*\/\n/, '')
    .replace(/^:root, :host \{[^}]*\}\n/, '')
    .replaceAll(/\n{2,}/g, '\n')
    .trim()
}

/** 某个选择器的声明块（不含花括号），找不到时返回 undefined */
export function block(css: string, selector: string): string | undefined {
  const start = css.indexOf(`${selector} {`)
  if (start === -1) return undefined
  const open = css.indexOf('{', start)
  return css.slice(open + 1, css.indexOf('}', open)).trim()
}
