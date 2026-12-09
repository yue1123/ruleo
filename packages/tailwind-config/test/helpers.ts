/**
 * 用真实的 Tailwind 编译器生成 CSS：传入类名，返回 utilities 层的输出。
 * 只引入 theme 和 utilities，不引入 preflight，输出里只有要检查的部分。
 * 编译后再经过 optimize（Lightning CSS）：和 Tailwind 的 Vite / PostCSS 插件一样展开嵌套，
 * 检查的是使用方实际拿到的 CSS（`:after` 单冒号、双引号都是它改写的）。
 */

import { fileURLToPath } from 'node:url'
import { compile, optimize } from '@tailwindcss/node'

export const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

/**
 * `entry` 默认是本包源码的入口 CSS，换成包名时用于检查发布产物。
 * theme 用 reference 引入：工具类能读到主题变量，输出里却不带 `:root` 上的变量定义，只留工具类生成的规则
 */
export async function build(
  candidates: string[],
  { base = PKG_ROOT, entry = './src/index.css' }: { base?: string; entry?: string } = {},
): Promise<string> {
  const css = `@import "tailwindcss/theme" theme(reference);\n@import "tailwindcss/utilities";\n@import "${entry}";\n`
  const compiler = await compile(css, { base, onDependency: () => {} })
  return withoutLicense(optimize(compiler.build(candidates)).code)
}

/** 去掉版权注释和空行 */
function withoutLicense(css: string): string {
  return css
    .replace(/^\/\*![^*]*\*\/\n/, '')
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
