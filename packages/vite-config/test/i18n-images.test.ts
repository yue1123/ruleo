/**
 * 多语言图片（conventions({ i18nImages })）：扫描图片目录，生成 CSS 和 TS；目录写错、缺图时报错或警告。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import { conventions } from '../src/index.ts'
import { collectImages } from '../src/features/i18n-images.ts'
import { buildIn, resolveIn, createProject } from './helpers.ts'

/** 图片内容随便写：Vite 不检查图片格式，内容不同 hash 才不同 */
const IMAGES = {
  'src/assets/i18n/zh/banner.png': 'zh-banner',
  'src/assets/i18n/zh/home/hero.png': 'zh-hero',
  'src/assets/i18n/en/banner.png': 'en-banner',
  'src/assets/i18n/zh-TW/banner.png': 'zh-tw-banner',
}

const ZH = { defaultLang: 'zh' }

function read(root: string, file: string): string {
  return readFileSync(path.join(root, file), 'utf8')
}

describe('生成', () => {
  it('CSS：默认语言写在 :root，其他语言写在 :root:lang()，每张图一个 bg-i18n-* 工具类', async () => {
    const root = createProject(IMAGES)
    await resolveIn(root, conventions({ i18nImages: ZH }))
    expect(read(root, 'src/i18n-images.css')).toBe(
      [
        '/* 由 @ruleo/vite-config 根据 src/assets/i18n 生成，不要手改：增删图片后运行 pnpm dev 或 pnpm build 更新 */',
        '/* 背景图写 bg-i18n-<名字>，按 <html lang> 切换；某个语言没有的图显示默认语言 zh 的 */',
        '',
        ':root {',
        '  --i18n-banner: url(./assets/i18n/zh/banner.png);',
        '  --i18n-home-hero: url(./assets/i18n/zh/home/hero.png);',
        '}',
        '',
        ':root:lang(en) {',
        '  --i18n-banner: url(./assets/i18n/en/banner.png);',
        '}',
        '',
        // zh-TW 排在 zh 之后：同样的优先级，更具体的语言写在后面才能覆盖
        ':root:lang(zh-TW) {',
        '  --i18n-banner: url(./assets/i18n/zh-TW/banner.png);',
        '}',
        '',
        '@utility bg-i18n-banner {',
        '  background-image: var(--i18n-banner);',
        '}',
        '',
        '@utility bg-i18n-home-hero {',
        '  background-image: var(--i18n-home-hero);',
        '}',
        '',
      ].join('\n'),
    )
  })

  it('TS：名字是字面量类型，语言统一小写', async () => {
    const root = createProject(IMAGES)
    await resolveIn(root, conventions({ i18nImages: ZH }))
    const module = read(root, 'src/i18n-images.ts')
    expect(module).toContain("export type I18nImageName = 'banner' | 'home-hero'")
    expect(module).toContain(
      "    'zh-tw': new URL('assets/i18n/zh-TW/banner.png', import.meta.url).href,",
    )
    expect(module).toContain("  return urls['zh'] ?? ''")
  })

  it('i18nImage 按 :lang() 的规则匹配：先完整的语言，再逐级去掉后缀，最后回退到默认语言', async () => {
    const root = createProject(IMAGES)
    await resolveIn(root, conventions({ i18nImages: ZH }))
    // 生成的模块是浏览器代码：去掉类型、把 new URL(…).href 换成相对路径后直接执行
    const source = read(root, 'src/i18n-images.ts')
      .replaceAll(/new URL\(('[^']+'), import\.meta\.url\)\.href/g, '$1')
      .replace(': Record<I18nImageName, Partial<Record<string, string>>>', '')
      .replace(/^export type .*$/m, '')
      .replace('name: I18nImageName, lang: string): string', 'name, lang)')
      .replace('export function', 'function')
    // eslint-disable-next-line no-new-func -- 执行的是本测试刚生成的代码，验证生成的查找逻辑本身
    const i18nImage = new Function(`${source}\nreturn i18nImage`)() as (
      name: string,
      lang: string,
    ) => string
    expect(i18nImage('banner', 'en-US')).toBe('assets/i18n/en/banner.png')
    expect(i18nImage('banner', 'zh-TW')).toBe('assets/i18n/zh-TW/banner.png')
    expect(i18nImage('banner', 'zh-tw')).toBe('assets/i18n/zh-TW/banner.png')
    expect(i18nImage('banner', 'zh-CN')).toBe('assets/i18n/zh/banner.png')
    expect(i18nImage('banner', 'ja')).toBe('assets/i18n/zh/banner.png')
    expect(i18nImage('home-hero', 'en')).toBe('assets/i18n/zh/home/hero.png')
  })

  it('构建：CSS 和 JS 里的图片都换成带 hash 的产物，每种语言一份', async () => {
    const root = createProject({
      ...IMAGES,
      'src/main.ts':
        "import './i18n-images.css'\nimport { i18nImage } from './i18n-images'\n\nconsole.log(i18nImage('banner', navigator.language))\n",
    })
    await buildIn(root, conventions({ i18nImages: ZH }), { build: { assetsInlineLimit: 0 } })
    const assets = readdirSync(path.join(root, 'dist/assets'))
    const pngs = assets.filter((file) => file.endsWith('.png'))
    // 两个 banner.png 内容不同，各自一份；home/hero.png 一份
    expect(pngs).toHaveLength(4)
    const css = assets.filter((file) => file.endsWith('.css'))
    const cssText = css.map((file) => read(root, `dist/assets/${file}`)).join('\n')
    expect(cssText).toMatch(/--i18n-banner: url\("?\/assets\/banner-[\w-]+\.png"?\)/)
    expect(cssText).toContain(':root:lang(en)')
    const js = assets
      .filter((file) => file.endsWith('.js'))
      .map((file) => read(root, `dist/assets/${file}`))
      .join('\n')
    expect(js.match(/\/assets\/banner-[\w-]+\.png/g)?.length).toBeGreaterThanOrEqual(3)
  })

  it('自定义 dir / css / ts：相对路径从生成文件的位置算', async () => {
    const root = createProject({ 'images/zh/logo.svg': '<svg/>' })
    await resolveIn(
      root,
      conventions({
        i18nImages: {
          defaultLang: 'zh',
          dir: 'images',
          css: 'src/styles/i18n.css',
          ts: 'src/i18n/images.ts',
        },
      }),
    )
    expect(read(root, 'src/styles/i18n.css')).toContain(
      '--i18n-logo: url(../../images/zh/logo.svg);',
    )
    expect(read(root, 'src/i18n/images.ts')).toContain(
      "new URL('../../images/zh/logo.svg', import.meta.url)",
    )
  })

  it('图片目录不存在、也没写 defaultLang 时什么都不做（默认开启不影响没有多语言图片的项目）', async () => {
    const root = createProject()
    await resolveIn(root, conventions())
    expect(existsSync(path.join(root, 'src/i18n-images.css'))).toBe(false)
    expect(existsSync(path.join(root, 'src/i18n-images.ts'))).toBe(false)
  })

  it('关闭：有图片目录也不生成', async () => {
    const root = createProject(IMAGES)
    await resolveIn(root, conventions({ i18nImages: false }))
    expect(existsSync(path.join(root, 'src/i18n-images.css'))).toBe(false)
  })
})

describe('报错', () => {
  it.each([
    [
      '有图片目录但没写 defaultLang',
      IMAGES,
      true,
      "有多语言图片目录 src/assets/i18n，要写明默认语言：conventions({ i18nImages: { defaultLang: 'en' } })",
    ],
    ['写了 defaultLang 但目录不存在', {}, ZH, '多语言图片目录 src/assets/i18n 不存在'],
    [
      '默认语言没有目录',
      { 'src/assets/i18n/en/banner.png': 'x' },
      ZH,
      '默认语言 zh 没有图片目录：新建 src/assets/i18n/zh/，或把 defaultLang 改成已有的语言（en）',
    ],
    [
      '默认语言缺图（没有可以回退的图）',
      { 'src/assets/i18n/zh/a.png': 'x', 'src/assets/i18n/en/b.png': 'x' },
      ZH,
      '默认语言 zh 缺少多语言图片 b：在 src/assets/i18n/zh/ 下补上',
    ],
    [
      '图片直接放在图片目录下',
      { 'src/assets/i18n/banner.png': 'x' },
      ZH,
      '图片要放进语言目录里：把 src/assets/i18n/banner.png 移到 src/assets/i18n/<语言>/ 下',
    ],
    [
      '语言目录名不是语言标签',
      { 'src/assets/i18n/chinese/banner.png': 'x' },
      ZH,
      '语言目录 src/assets/i18n/chinese 要改名',
    ],
    [
      '文件名有大写或下划线（不能用作类名）',
      { 'src/assets/i18n/zh/Top_Banner.png': 'x' },
      ZH,
      '多语言图片 src/assets/i18n/zh/Top_Banner.png 要改名',
    ],
    [
      '不是图片',
      { 'src/assets/i18n/zh/readme.md': 'x' },
      ZH,
      '多语言图片目录里只能放图片，移走 src/assets/i18n/zh/readme.md',
    ],
    [
      '子目录连接后重名',
      { 'src/assets/i18n/zh/home/hero.png': 'x', 'src/assets/i18n/zh/home-hero.svg': 'x' },
      ZH,
      '多语言图片重名，删掉或改名其中一张',
    ],
    [
      '同名不同格式',
      { 'src/assets/i18n/zh/a.png': 'x', 'src/assets/i18n/zh/a.webp': 'x' },
      ZH,
      '多语言图片重名',
    ],
  ])('%s', async (_, files, i18nImages, message) => {
    const root = createProject(files)
    await expect(resolveIn(root, conventions({ i18nImages }))).rejects.toThrow(message)
  })

  it('子选项名写错、值不是字符串时报错', () => {
    // @ts-expect-error 故意写错的子选项名
    expect(() => conventions({ i18nImages: { defaultLocale: 'zh' } })).toThrow(
      'conventions({ i18nImages }) 没有选项 "defaultLocale"：可用的选项是 defaultLang、dir、css、ts',
    )
    // @ts-expect-error 故意传数字
    expect(() => conventions({ i18nImages: { dir: 1 } })).toThrow(
      'conventions({ i18nImages: { dir } }) 要写成非空字符串',
    )
  })

  it('其他语言缺图时警告，并回退到默认语言', () => {
    const root = createProject({
      'src/assets/i18n/zh/a.png': 'x',
      'src/assets/i18n/zh/b.png': 'x',
      'src/assets/i18n/en/a.png': 'x',
    })
    const warnings: string[] = []
    const set = collectImages(
      path.join(root, 'src/assets/i18n'),
      'src/assets/i18n',
      'zh',
      (message) => {
        warnings.push(message)
      },
    )
    expect(set?.names).toEqual(['a', 'b'])
    expect(warnings).toEqual([
      '[ruleo:i18n-images] src/assets/i18n/en/ 缺少 b，这个语言下显示默认语言 zh 的图',
    ])
  })
})
