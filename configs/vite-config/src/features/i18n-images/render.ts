/**
 * 生成文件的内容：
 *
 * - CSS：每张图一个变量 `--i18n-<名字>`，`:root` 上是默认语言的图，`:root:lang(<语言>)` 覆盖成该语言的图；
 *   再给每张图一个固定的工具类 `bg-i18n-<名字>`。切换语言只改 `<html lang>`，浏览器只下载当前语言的图
 * - TS：`i18nImage(名字, 语言)` 返回 `<img src>` 用的地址，名字有字面量类型。每条语句前都带 `// prettier-ignore`：
 *   文件要提交，不带的话使用方的 Prettier 会按自己的配置改写它，下次生成又改回来（test/i18n-images.test.ts 守着）
 */

import type { LangImages, I18nImageSet } from './scan.ts'

import { relativeUrl } from './url.ts'

/** 生成文件开头的固定前缀：用来认出「之前生成过、现在图片删光了」的旧文件 */
export const GENERATED_MARK = '由 @ruleo/vite-config 根据 '

function headerText(relativeDirectory: string): string {
  return `${GENERATED_MARK}${relativeDirectory} 生成，不要手改：增删图片后运行 pnpm dev 或 pnpm build 更新`
}

export function renderCss(set: I18nImageSet, cssFile: string, relativeDirectory: string): string {
  const block = (selector: string, images: LangImages): string => {
    const declarations: string[] = []
    for (const name of set.names) {
      const file = images.get(name)
      if (file !== undefined)
        declarations.push(`  --i18n-${name}: url(${relativeUrl(cssFile, file)});`)
    }
    return `${selector} {\n${declarations.join('\n')}\n}\n`
  }
  const blocks = [block(':root', set.langs.get(set.defaultLang)!.images)]
  for (const [key, { directory, images }] of set.langs) {
    if (key !== set.defaultLang && images.size > 0)
      blocks.push(block(`:root:lang(${directory})`, images))
  }
  const utilities = set.names.map(
    (name) => `@utility bg-i18n-${name} {\n  background-image: var(--i18n-${name});\n}\n`,
  )
  return [
    `/* ${headerText(relativeDirectory)} */`,
    `/* 背景图写 bg-i18n-<名字>，按 <html lang> 切换；某个语言没有的图显示默认语言 ${set.defaultLang} 的 */`,
    '',
    [...blocks, ...utilities].join('\n'),
  ].join('\n')
}

export function renderModule(set: I18nImageSet, tsFile: string, relativeDirectory: string): string {
  // 一次算出每张图的地址：glob 的列表和 IMAGES 的各项用同一份
  const urls: string[] = []
  const entries = set.names.map((name) => {
    const lines: string[] = []
    for (const [key, { images }] of set.langs) {
      const file = images.get(name)
      if (file === undefined) continue
      const url = relativeUrl(tsFile, file)
      urls.push(url)
      lines.push(`    '${key}': URLS['${url}'],`)
    }
    return `  '${name}': {\n${lines.join('\n')}\n  },`
  })
  return [
    `// ${headerText(relativeDirectory)}`,
    '',
    // 用 glob 而不是 new URL(…, import.meta.url)：后者在 SSR 里得到 file:// 地址；也不用逐个 import，免得受使用方的 import 排序规则影响
    '// prettier-ignore',
    'const URLS: Partial<Record<string, string>> = import.meta.glob([',
    ...urls.map((url) => `  '${url}',`),
    "], { eager: true, query: '?url', import: 'default' })",
    '',
    '// prettier-ignore',
    'const IMAGES: Record<I18nImageName, Partial<Record<string, string>>> = {',
    ...entries,
    '}',
    '',
    `/** 多语言图片的名字：${relativeDirectory}/<语言>/ 下的文件名（子目录用 - 连接） */`,
    '// prettier-ignore',
    `export type I18nImageName = ${set.names.map((name) => `'${name}'`).join(' | ')}`,
    '',
    '/**',
    ' * 多语言图片在某个语言下的地址，给 `<img src>` 用；背景图不用它，写类名 `bg-i18n-<名字>`。',
    ' * `lang` 传当前语言（如 vue-i18n 的 `locale.value`、i18next 的 `i18n.language`），匹配规则和 CSS 的 `:lang()` 相同：',
    ` * \`en-US\` 先找 en-us，再找 en，都没有时用默认语言 ${set.defaultLang} 的图；\`zh_CN\` 这种下划线写法也认。`,
    ' * @param name - 图片名',
    ' * @param lang - 当前语言',
    ' * @returns 图片地址',
    ' */',
    '// prettier-ignore',
    'export function i18nImage(name: I18nImageName, lang: string): string {',
    '  const urls = IMAGES[name]',
    // zh_CN 这种下划线写法（Java、Android、部分 i18n 库的习惯）当成 zh-CN；只认自己的键，不碰原型链上的 constructor 等
    "  const parts = lang.toLowerCase().replaceAll('_', '-').split('-')",
    '  while (parts.length > 0) {',
    "    const key = parts.join('-')",
    '    const url = Object.hasOwn(urls, key) ? urls[key] : undefined',
    '    if (url !== undefined) return url',
    '    parts.pop()',
    '  }',
    `  return urls['${set.defaultLang}'] ?? ''`,
    '}',
    '',
  ].join('\n')
}
