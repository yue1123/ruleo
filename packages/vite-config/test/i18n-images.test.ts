/**
 * 多语言图片（conventions({ i18nImages })）：扫描图片目录，生成 CSS 和 TS；目录写错、缺图时报错或警告。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'vite'
import { pathToFileURL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { it, expect, describe } from 'vitest'
import {
  rmSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'

import { conventions } from '../src/index.ts'
import { buildIn, resolveIn, createProject } from './helpers.ts'
import { relativeUrl, collectImages, findCaseCollision } from '../src/features/i18n-images.ts'

/** 图片内容随便写：Vite 不检查图片格式，内容不同 hash 才不同 */
const IMAGES = {
  'src/assets/i18n/zh/banner.png': 'zh-banner',
  'src/assets/i18n/zh/home/hero.png': 'zh-hero',
  'src/assets/i18n/en/banner.png': 'en-banner',
  'src/assets/i18n/zh-TW/banner.png': 'zh-tw-banner',
}

const ZH = { defaultLang: 'zh' }

/** 临时目录所在的文件系统是否区分大小写 */
function isCaseSensitive(): boolean {
  const directory = mkdtempSync(path.join(tmpdir(), 'case-'))
  try {
    writeFileSync(path.join(directory, 'a'), '')
    return !existsSync(path.join(directory, 'A'))
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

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
    expect(module).toContain("    'zh-tw': URLS['./assets/i18n/zh-TW/banner.png'],")
    expect(module).toContain("], { eager: true, query: '?url', import: 'default' })")
    expect(module).toContain("  return urls['zh'] ?? ''")
  })

  it('i18nImage 按 :lang() 的规则匹配：先完整的语言，再逐级去掉后缀，最后回退到默认语言（在 SSR 里运行）', async () => {
    const root = createProject(IMAGES)
    // SSR 加载生成的模块：new URL(…, import.meta.url) 在这里会得到 file:// 地址，glob 的 ?url 得到可以放进 src 的地址
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      appType: 'custom',
      server: { middlewareMode: true, ws: false },
      plugins: conventions({ i18nImages: ZH }),
    })
    try {
      const { i18nImage } = (await server.ssrLoadModule('/src/i18n-images.ts')) as {
        i18nImage: (name: string, lang: string) => string
      }
      expect(i18nImage('banner', 'en-US')).toBe('/src/assets/i18n/en/banner.png')
      expect(i18nImage('banner', 'zh-TW')).toBe('/src/assets/i18n/zh-TW/banner.png')
      expect(i18nImage('banner', 'zh-tw')).toBe('/src/assets/i18n/zh-TW/banner.png')
      expect(i18nImage('banner', 'zh-CN')).toBe('/src/assets/i18n/zh/banner.png')
      expect(i18nImage('banner', 'ja')).toBe('/src/assets/i18n/zh/banner.png')
      expect(i18nImage('home-hero', 'en')).toBe('/src/assets/i18n/zh/home/hero.png')
      // 下划线写法当成 -
      expect(i18nImage('banner', 'en_US')).toBe('/src/assets/i18n/en/banner.png')
      expect(i18nImage('banner', 'zh_TW')).toBe('/src/assets/i18n/zh-TW/banner.png')
      // 原型链上的名字不算语言，回退到默认语言
      expect(i18nImage('banner', 'constructor')).toBe('/src/assets/i18n/zh/banner.png')
      expect(i18nImage('banner', 'toString')).toBe('/src/assets/i18n/zh/banner.png')
    } finally {
      await server.close()
    }
  })

  it('SSR 构建：i18nImage 返回带 hash 的地址，不是 file://', async () => {
    const root = createProject(IMAGES)
    await buildIn(root, conventions({ i18nImages: ZH }), {
      build: { ssr: 'src/i18n-images.ts', outDir: 'dist-ssr', assetsInlineLimit: 0 },
    })
    const { i18nImage } = (await import(
      pathToFileURL(path.join(root, 'dist-ssr/i18n-images.js')).href
    )) as { i18nImage: (name: string, lang: string) => string }
    expect(i18nImage('banner', 'en')).toMatch(/^\/assets\/banner-[\w-]+\.png$/)
    expect(i18nImage('banner', 'en')).not.toBe(i18nImage('banner', 'zh'))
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
    expect(read(root, 'src/i18n/images.ts')).toContain("  '../../images/zh/logo.svg',")
  })

  it('经 Tailwind 构建：CSS 放在子目录、由入口 @import 时，url() 按生成文件的位置改成带 hash 的地址', async () => {
    const root = createProject({
      ...IMAGES,
      'src/style.css': "@import 'tailwindcss';\n@import './styles/i18n-images.css';\n",
      'src/main.ts': "import './style.css'\n\ndocument.body.className = 'bg-i18n-banner'\n",
    })
    await buildIn(
      root,
      [tailwindcss(), conventions({ i18nImages: { ...ZH, css: 'src/styles/i18n-images.css' } })],
      { build: { assetsInlineLimit: 0 } },
    )
    const assets = readdirSync(path.join(root, 'dist/assets'))
    const css = assets
      .filter((file) => file.endsWith('.css'))
      .map((file) => read(root, `dist/assets/${file}`))
      .join('\n')
    const banners = css.match(/--i18n-banner: ?url\("?\/assets\/banner-[\w-]+\.png"?\)/g)
    // zh（:root）、en、zh-TW 三份，都改写成了产物地址
    expect(banners).toHaveLength(3)
    expect(css).toMatch(/\.bg-i18n-banner ?\{\s*background-image: ?var\(--i18n-banner\)/)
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
      '写了 defaultLang，但语言目录里没有一张图片（只有隐藏文件）',
      { 'src/assets/i18n/zh/.gitkeep': '' },
      ZH,
      '多语言图片目录 src/assets/i18n 里还没有图片',
    ],
    [
      'dir 指向一个文件',
      { 'src/assets/i18n': 'x' },
      ZH,
      '多语言图片目录 src/assets/i18n 是一个文件，不是目录',
    ],
    [
      '图片目录的路径里有引号（写进 CSS、TS 不安全）',
      { "src/it's/zh/a.png": 'x' },
      { defaultLang: 'zh', dir: "src/it's" },
      "生成文件到多语言图片的路径 ./it's/zh/a.png 里有空白、引号、括号、#、?、% 或反斜杠",
    ],
    [
      '图片目录的路径里有 #（Vite 会当成 hash）',
      { 'src/a#b/zh/a.png': 'x' },
      { defaultLang: 'zh', dir: 'src/a#b' },
      '生成文件到多语言图片的路径 ./a#b/zh/a.png 里有空白',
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

  it('relativeUrl：以点开头的目录也补上 ./；Windows 上跨盘符时报错', () => {
    expect(relativeUrl('/p/src/i18n.css', '/p/src/.assets/zh/a.png')).toBe('./.assets/zh/a.png')
    expect(relativeUrl('/p/src/styles/i18n.css', '/p/src/assets/zh/a.png')).toBe(
      '../assets/zh/a.png',
    )
    expect(
      relativeUrl(
        String.raw`C:\app\src\i18n.css`,
        String.raw`C:\app\src\assets\zh\a.png`,
        path.win32,
      ),
    ).toBe('./assets/zh/a.png')
    expect(() =>
      relativeUrl(String.raw`C:\app\src\i18n.css`, String.raw`D:\shared\zh\a.png`, path.win32),
    ).toThrow('不在同一个盘上，写不出相对路径')
  })

  it('符号链接的语言目录和子目录照常扫描，链接指回上层也不会无限递归', async () => {
    const root = createProject({
      'src/assets/i18n/zh/banner.png': 'x',
      'shared/ja/banner.png': 'y',
      'shared/home/hero.png': 'z',
      'src/assets/i18n/zh/home/hero.png': 'w',
    })
    // 语言目录是链接、语言目录里的子目录是链接、子目录里有指回语言目录的链接
    symlinkSync(path.join(root, 'shared/ja'), path.join(root, 'src/assets/i18n/ja'), 'dir')
    symlinkSync(path.join(root, 'shared/home'), path.join(root, 'shared/ja/home'), 'dir')
    symlinkSync(path.join(root, 'shared/ja'), path.join(root, 'shared/home/loop'), 'dir')
    await resolveIn(root, conventions({ i18nImages: ZH }))
    const css = read(root, 'src/i18n-images.css')
    expect(css).toContain(':root:lang(ja) {')
    expect(css).toContain('--i18n-home-hero: url(./assets/i18n/ja/home/hero.png);')
  })

  it('findCaseCollision：只差大小写的语言目录', () => {
    expect(findCaseCollision(['en', 'zh', 'zh-TW', 'zh-tw'])).toEqual(['zh-TW', 'zh-tw'])
    expect(findCaseCollision(['en', 'zh', 'zh-TW'])).toBeUndefined()
  })

  // macOS、Windows 默认的文件系统不区分大小写，造不出两个目录，只在 Linux（CI）上跑
  it.runIf(isCaseSensitive())('语言目录只差大小写时报错', async () => {
    const root = createProject({
      'src/assets/i18n/zh/a.png': 'x',
      'src/assets/i18n/zh-TW/a.png': 'x',
      'src/assets/i18n/zh-tw/a.png': 'y',
    })
    await expect(resolveIn(root, conventions({ i18nImages: ZH }))).rejects.toThrow(
      '语言目录 src/assets/i18n/zh-TW 和 src/assets/i18n/zh-tw 只差大小写，是同一个语言：合并成一个目录',
    )
  })

  it('没写 defaultLang、语言目录里没有图片时什么都不做，不生成空的类型', async () => {
    const root = createProject({ 'src/assets/i18n/zh/.gitkeep': '' })
    await resolveIn(root, conventions())
    expect(existsSync(path.join(root, 'src/i18n-images.ts'))).toBe(false)
  })

  const STALE =
    'src/assets/i18n 下已经没有多语言图片，删掉旧的生成文件 src/i18n-images.css、src/i18n-images.ts，并去掉 CSS 入口里对它的 @import'

  it('图片目录删掉后，旧的生成文件还在时报错（它们还引用着删掉的图片）', async () => {
    const root = createProject({ 'src/assets/i18n/zh/banner.png': 'x' })
    await resolveIn(root, conventions({ i18nImages: ZH }))
    rmSync(path.join(root, 'src/assets/i18n'), { recursive: true })
    await expect(resolveIn(root, conventions())).rejects.toThrow(STALE)
  })

  it('图片删光、只剩空的语言目录时，旧的生成文件还在也报错', async () => {
    const root = createProject({ 'src/assets/i18n/zh/banner.png': 'x' })
    await resolveIn(root, conventions({ i18nImages: ZH }))
    rmSync(path.join(root, 'src/assets/i18n/zh/banner.png'))
    await expect(resolveIn(root, conventions())).rejects.toThrow(STALE)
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
