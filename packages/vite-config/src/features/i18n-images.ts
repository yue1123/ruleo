/**
 * 多语言图片：扫描按语言分目录的图片（默认 `src/assets/i18n/<语言>/<名字>.png`），生成两个要提交的文件：
 *
 * - CSS（默认 `src/i18n-images.css`）：每张图一个变量 `--i18n-<名字>`，`:root` 上是默认语言的图，
 *   `:root:lang(<语言>)` 覆盖成该语言的图；再给每张图一个固定的工具类 `bg-i18n-<名字>`。
 *   切换语言只改 `<html lang>`，浏览器只下载当前语言的图
 * - TS（默认 `src/i18n-images.ts`）：`i18nImage(名字, 语言)` 返回 `<img src>` 用的地址，名字有字面量类型。
 *   地址用 `import.meta.glob(…, { query: '?url' })` 取：dev、build、SSR、Vitest 里都是可以直接放进 `src` 的地址
 *
 * 为什么生成真实文件而不是虚拟模块：Tailwind 只认 CSS 入口引入的文件，ESLint 的类名检查、tsc 也只读磁盘上的文件；
 * 为什么不能在 CSS 里按语言拼路径：`url()` 里不能用 `var()`，类名也不能拼接。
 *
 * dev 启动和 build 时各生成一次；dev 运行中监听图片目录，增删图片、改名、增删语言目录后重新生成，
 * 写出的文件由 Vite 照常热更新。内容没变时不写文件。监听中出错不中断 dev：打印出来并显示在浏览器的错误浮层上，改好后自动恢复。
 * 某个语言缺图时回退到默认语言并警告，默认语言缺图直接报错。
 * 图片删光后旧的生成文件还在时报错（它们还引用着已删除的图片），不自动删除：CSS 入口里的 `@import` 要人一起去掉。
 */

import type { Dirent } from 'node:fs'
import type { Plugin, ViteDevServer } from 'vite'

import path from 'node:path'
import { statSync, existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'

import { ConventionsError } from '../errors.ts'
import { toPosix, compareStrings, writeGeneratedFile } from '../files.ts'

export interface I18nImagesOptions {
  /**
   * 默认语言（图片目录下的一个语言目录名，如 `'en'`）：`:root` 上用它的图，其他语言缺图时也回退到它
   * @default 'zh'
   */
  defaultLang?: string
  /**
   * 图片目录（相对项目根目录），下一层是语言目录（`zh`、`en`、`zh-TW`），语言目录里放图片，可以再分子目录。
   * 目录不存在时什么都不做
   * @default 'src/assets/i18n'
   */
  dir?: string
  /**
   * 生成的 CSS 的位置（相对项目根目录），要在 Tailwind 的 CSS 入口里 `@import` 它
   * @default 'src/i18n-images.css'
   */
  css?: string
  /**
   * 生成的 TS 模块的位置（相对项目根目录），`<img>` 从这里引入 `i18nImage`
   * @default 'src/i18n-images.ts'
   */
  ts?: string
}

/** 没写 defaultLang 时的默认语言 */
const DEFAULT_LANG = 'zh'

/** 没写 dir 时的图片目录 */
const DEFAULT_DIR = 'src/assets/i18n'

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg']

/** 语言目录名：BCP 47 语言标签（`zh`、`en`、`zh-TW`、`zh-Hant-TW`），和 `<html lang>`、`:lang()` 用同一种写法 */
const LANG = /^[A-Za-z]{2,3}(?:-[\dA-Za-z]{2,8})*$/

/** 图片名（子目录用 `-` 连接后）：小写字母、数字和单个 `-`，直接用作类名和变量名 */
const NAME = /^[\da-z]+(?:-[\da-z]+)*$/

/** 名字 → 图片文件的绝对路径 */
type LangImages = Map<string, string>

interface LangDirectory {
  /** 目录名原样（`zh-TW`），写进报错和 `:lang()` */
  directory: string
  images: LangImages
}

/** 是不是目录；符号链接跟随到目标（monorepo 里链接到别处的共用图片也照常扫描），只有链接才多一次 stat */
function isDirectory(entry: Dirent, file: string): boolean {
  return entry.isDirectory() || (entry.isSymbolicLink() && statSync(file).isDirectory())
}

/**
 * 一个语言目录下的所有图片；名字是去掉扩展名的相对路径，子目录用 `-` 连接（`home/banner.png` → `home-banner`）。
 * `label` 是报错里显示的语言目录（`src/assets/i18n/zh`）
 */
function scanLang(langDirectory: string, label: string): LangImages {
  const images: LangImages = new Map()
  /** 走过的目录（真实路径）：符号链接指回上层时不会无限递归 */
  const visited = new Set<string>()
  const walk = (directory: string): void => {
    const real = realpathSync(directory)
    if (visited.has(real)) return
    visited.add(real)
    const entries = readdirSync(directory, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const file = path.join(directory, entry.name)
      if (isDirectory(entry, file)) {
        walk(file)
        continue
      }
      const relative = toPosix(path.relative(langDirectory, file))
      const extension = path.extname(entry.name).toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(extension)) {
        throw new ConventionsError(
          `多语言图片目录里只能放图片，移走 ${label}/${relative}：支持的格式是 ${IMAGE_EXTENSIONS.join('、')}`,
        )
      }
      const name = relative.slice(0, -extension.length).replaceAll('/', '-')
      if (!NAME.test(name)) {
        throw new ConventionsError(
          `多语言图片 ${label}/${relative} 要改名：文件名和子目录名只能用小写字母、数字和 -（名字会用作类名 bg-i18n-${name}）`,
        )
      }
      const existing = images.get(name)
      if (existing !== undefined) {
        throw new ConventionsError(
          `多语言图片重名，删掉或改名其中一张：${label}/ 下的 ${toPosix(path.relative(langDirectory, existing))} 和 ${relative} 都叫 ${name}`,
        )
      }
      images.set(name, file)
    }
  }
  walk(langDirectory)
  return images
}

/**
 * 小写的语言 → 语言目录。`:lang()` 和 `i18nImage` 都不区分大小写，键统一成小写：
 * 只差大小写的两个目录（大小写敏感的文件系统上 `zh-TW` 和 `zh-tw` 可以同时存在）就是同一个键，在这里报错。
 * 按码点排序：`zh` 在 `zh-tw` 前面，更具体的语言排在后面、覆盖前面的
 */
function scan(directory: string, relativeDirectory: string): Map<string, LangDirectory> {
  const langs = new Map<string, LangDirectory>()
  const entries = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    // 小写相同（只差大小写）时再按原名排，报错里的先后不随 readdir 的顺序变化
    .toSorted(
      (a, b) =>
        compareStrings(a.name.toLowerCase(), b.name.toLowerCase()) ||
        compareStrings(a.name, b.name),
    )
  for (const entry of entries) {
    const label = `${relativeDirectory}/${entry.name}`
    if (!isDirectory(entry, path.join(directory, entry.name))) {
      throw new ConventionsError(
        `图片要放进语言目录里：把 ${label} 移到 ${relativeDirectory}/<语言>/ 下（如 ${relativeDirectory}/zh/${entry.name}）`,
      )
    }
    if (!LANG.test(entry.name)) {
      throw new ConventionsError(
        `语言目录 ${label} 要改名：用 <html lang> 的写法（BCP 47 语言标签），如 zh、en、zh-TW`,
      )
    }
    const key = entry.name.toLowerCase()
    const same = langs.get(key)
    if (same !== undefined) {
      throw new ConventionsError(
        `语言目录 ${relativeDirectory}/${same.directory} 和 ${label} 只差大小写，是同一个语言：合并成一个目录`,
      )
    }
    langs.set(key, {
      directory: entry.name,
      images: scanLang(path.join(directory, entry.name), label),
    })
  }
  return langs
}

export interface I18nImageSet {
  /** 小写的默认语言 */
  defaultLang: string
  /** 所有语言里出现过的图片名，按码点排序 */
  names: string[]
  /** 小写的语言 → 语言目录 */
  langs: Map<string, LangDirectory>
  /** 其他语言缺图的警告，由调用方决定什么时候打印 */
  warnings: string[]
}

/**
 * 读取并检查图片目录；目录不存在、或者里面没有一张图片时返回 `undefined`（明确写了 defaultLang 时报错）。
 * `defaultLang` 是使用方写的值，没写时是 `undefined`、按 `zh` 处理：区分开来，没用这个功能的项目才不会报错。
 * 默认语言缺图报错（没有可以回退的图），其他语言缺图记进 `warnings`。
 */
export function collectImages(
  directory: string,
  relativeDirectory: string,
  defaultLang: string | undefined,
): I18nImageSet | undefined {
  const stat = statSync(directory, { throwIfNoEntry: false })
  if (stat === undefined) {
    if (defaultLang !== undefined) {
      throw new ConventionsError(
        `多语言图片目录 ${relativeDirectory} 不存在：按 ${relativeDirectory}/<语言>/<名字>.png 放图片，或用 conventions({ i18nImages: { dir: '...' } }) 指向实际的目录`,
      )
    }
    return undefined
  }
  if (!stat.isDirectory()) {
    throw new ConventionsError(
      `多语言图片目录 ${relativeDirectory} 是一个文件，不是目录：用 conventions({ i18nImages: { dir: '...' } }) 指向放语言目录的那个目录`,
    )
  }
  const langs = scan(directory, relativeDirectory)
  const allNames = new Set<string>()
  for (const { images } of langs.values()) {
    for (const image of images.keys()) allNames.add(image)
  }
  // 没有一张图片时不生成：生成出来的类型是空的联合类型，写不出合法的 TS
  if (allNames.size === 0) {
    if (defaultLang !== undefined) {
      throw new ConventionsError(
        `多语言图片目录 ${relativeDirectory} 里还没有图片：按 ${relativeDirectory}/<语言>/<名字>.png 放图片，或者去掉 conventions({ i18nImages }) 的选项`,
      )
    }
    return undefined
  }
  const lang = defaultLang ?? DEFAULT_LANG
  const defaultKey = lang.toLowerCase()
  if (!langs.has(defaultKey)) {
    const fallback =
      defaultLang === undefined ? `（没写 defaultLang 时默认是 ${DEFAULT_LANG}）` : ''
    const directories: string[] = []
    for (const { directory: name } of langs.values()) directories.push(name)
    throw new ConventionsError(
      `默认语言 ${lang} 没有图片目录${fallback}：新建 ${relativeDirectory}/${lang}/，或用 conventions({ i18nImages: { defaultLang: '${directories[0] ?? DEFAULT_LANG}' } }) 改成已有的语言（${directories.join('、')}）`,
    )
  }
  const names = [...allNames].toSorted(compareStrings)
  const warnings: string[] = []
  for (const [key, { directory: name, images }] of langs) {
    const missing = names.filter((image) => !images.has(image))
    if (missing.length === 0) continue
    if (key === defaultKey) {
      throw new ConventionsError(
        `默认语言 ${lang} 缺少多语言图片 ${missing.join('、')}：在 ${relativeDirectory}/${name}/ 下补上（其他语言缺图时会回退到默认语言，默认语言不能缺）`,
      )
    }
    warnings.push(
      `[ruleo:i18n-images] ${relativeDirectory}/${name}/ 缺少 ${missing.join('、')}，这个语言下显示默认语言 ${lang} 的图`,
    )
  }
  return { defaultLang: defaultKey, names, langs, warnings }
}

/**
 * 生成文件里写不安全的字符：CSS 的 url() 不加引号时不能有空白、引号、括号、反斜杠，`#`、`?` 会被 Vite 当成 hash 和 query，
 * `%` 会被当成转义。路径里有这些字符时直接报错，不去转义：转义后的写法还会被使用方的 Prettier 改来改去
 */
const UNSAFE_PATH = /[\s"'()\\#?%]/

/**
 * 从生成文件所在目录指向图片的相对路径，以 `./` 或 `../` 开头（`.assets/` 这类以点开头的目录也补上 `./`）。
 * `platform` 只在测试里换成 `path.win32`，模拟 Windows 跨盘符
 */
export function relativeUrl(
  from: string,
  file: string,
  platform: path.PlatformPath = path,
): string {
  const relative = platform.relative(platform.dirname(from), file)
  if (platform.isAbsolute(relative)) {
    throw new ConventionsError(
      `生成文件 ${from} 和图片 ${file} 不在同一个盘上，写不出相对路径：把图片目录（dir）和生成文件（css、ts）放在同一个盘的项目里`,
    )
  }
  const posix = toPosix(relative, platform.sep)
  const url = posix.startsWith('../') ? posix : `./${posix}`
  if (UNSAFE_PATH.test(url)) {
    throw new ConventionsError(
      `生成文件到多语言图片的路径 ${url} 里有空白、引号、括号、#、?、% 或反斜杠，写进 CSS 和 import.meta.glob 不安全：把图片目录（dir）或生成文件（css、ts）放到路径里没有这些字符的位置`,
    )
  }
  return url
}

/** 生成文件开头的固定前缀：用来认出「之前生成过、现在图片删光了」的旧文件 */
const GENERATED_MARK = '由 @ruleo/vite-config 根据 '

function headerText(relativeDirectory: string): string {
  return `${GENERATED_MARK}${relativeDirectory} 生成，不要手改：增删图片后运行 pnpm dev 或 pnpm build 更新`
}

function renderCss(set: I18nImageSet, cssFile: string, relativeDirectory: string): string {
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

function renderModule(set: I18nImageSet, tsFile: string, relativeDirectory: string): string {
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

function isGenerated(file: string): boolean {
  return existsSync(file) && readFileSync(file, 'utf8').includes(GENERATED_MARK)
}

interface GenerateResult {
  /** 写了哪些生成文件（相对项目根目录）；内容都没变时是空数组 */
  written: string[]
  /** 其他语言缺图的警告 */
  warnings: string[]
}

function generateI18nImages(root: string, options: I18nImagesOptions): GenerateResult {
  const {
    defaultLang,
    dir: imageDirectory = DEFAULT_DIR,
    css = 'src/i18n-images.css',
    ts = 'src/i18n-images.ts',
  } = options
  const relativeDirectory = toPosix(path.normalize(imageDirectory)).replace(/\/$/, '')
  const set = collectImages(path.resolve(root, imageDirectory), relativeDirectory, defaultLang)
  const cssFile = path.resolve(root, css)
  const tsFile = path.resolve(root, ts)
  if (set === undefined) {
    // 图片删光了但旧的生成文件还在：它们引用着已删除的图片，构建会报一个看不出原因的「找不到文件」
    const stale = [
      [css, cssFile],
      [ts, tsFile],
    ]
      .filter(([, file]) => isGenerated(file!))
      .map(([name]) => name)
    if (stale.length > 0) {
      throw new ConventionsError(
        `${relativeDirectory} 下已经没有多语言图片，删掉旧的生成文件 ${stale.join('、')}，并去掉 CSS 入口里对它的 @import；还要用的话把图片放回 ${relativeDirectory}/<语言>/`,
      )
    }
    return { written: [], warnings: [] }
  }
  const outputs: [name: string, file: string, content: string][] = [
    [css, cssFile, renderCss(set, cssFile, relativeDirectory)],
    [ts, tsFile, renderModule(set, tsFile, relativeDirectory)],
  ]
  const written = outputs
    .filter(
      ([, file, content]) =>
        writeGeneratedFile(
          file,
          content,
          `无法写入多语言图片的生成文件 ${file}：检查路径和权限，或用 conventions({ i18nImages: { css: '...', ts: '...' } }) 换个位置`,
        ) === 'written',
    )
    .map(([name]) => name)
  return { written, warnings: set.warnings }
}

/** 真实路径（解析符号链接）；路径还不存在时解析最近的已存在的上级目录，再接上剩下的部分 */
function realpathOf(file: string): string {
  let existing = file
  while (!existsSync(existing) && path.dirname(existing) !== existing)
    existing = path.dirname(existing)
  return path.join(realpathSync(existing), path.relative(existing, file))
}

/** 连续的文件事件（一次拖进多张图、移动整个目录）合成一次生成 */
const WATCH_DELAY = 50

/**
 * dev 运行中监听图片目录：目录里有改动就重新生成（改图片内容不影响生成结果，不会写文件，图片本身交给 Vite 的热更新）。
 * 出错时不抛出（会让 dev server 退出），打印并推到浏览器的错误浮层；改好后生成的文件变了由热更新关掉浮层，没变时刷新一次页面
 */
function watchI18nImages(server: ViteDevServer, options: I18nImagesOptions): void {
  const { root, logger } = server.config
  const directory = path.resolve(root, options.dir ?? DEFAULT_DIR)
  // 在项目根目录里的目录 Vite 已经在监听，add 只是为了 dir 指到根目录外的情况；目录还不存在时也能等它被创建
  server.watcher.add(directory)
  let timer: ReturnType<typeof setTimeout> | undefined
  /** 上一次生成出错了：浏览器上还显示着错误浮层 */
  let hasFailed = false
  const { hot } = server.environments.client
  const regenerate = (): void => {
    try {
      const { written, warnings } = generateI18nImages(root, options)
      // 从出错中恢复、生成结果又和出错前一样时不会写文件，也就没有热更新替浏览器关掉浮层：刷新一次页面
      if (hasFailed && written.length === 0) hot.send({ type: 'full-reload' })
      hasFailed = false
      // 缺图的警告只在生成结果变了时打印：改一张图的内容不会重复刷出同样的警告
      if (written.length === 0) return
      logger.info(`[ruleo:i18n-images] 图片有增删，已更新 ${written.join('、')}`, {
        timestamp: true,
      })
      for (const warning of warnings) logger.warn(warning, { timestamp: true })
    } catch (error) {
      hasFailed = true
      const message = error instanceof Error ? error.message : String(error)
      logger.error(`[ruleo:i18n-images] ${message}`, { timestamp: true })
      hot.send({
        type: 'error',
        err: { message, stack: '', plugin: 'ruleo:i18n-images' },
      })
    }
  }
  // 监听事件给出的可能是真实路径（macOS 的 /var 实际是 /private/var，项目或图片目录也可能是符号链接）：两种写法都认。
  // 事件里的路径不能反过来求真实路径：unlink 时文件已经不在了
  const directories = [directory, realpathOf(directory)]
  const isInside = (file: string): boolean =>
    directories.some((parent) => {
      const relative = path.relative(parent, file)
      return !relative.startsWith('..') && !path.isAbsolute(relative)
    })
  const onChange = (file: string): void => {
    if (!isInside(file)) return
    clearTimeout(timer)
    timer = setTimeout(regenerate, WATCH_DELAY)
  }
  // 所有事件都听（change 也是：macOS 的文件事件会合并，新建的文件有时报成 change）；生成结果不变时不会写文件
  server.watcher.on('all', (_event, file) => {
    onChange(file)
  })
  server.httpServer?.once('close', () => {
    clearTimeout(timer)
  })
}

const OPTION_NAMES = ['defaultLang', 'dir', 'css', 'ts']

/** 子选项名写错（如 `defaultLocale`）、值不是字符串时直接报错，不静默忽略 */
function validateI18nImagesOptions(options: I18nImagesOptions): void {
  for (const [key, value] of Object.entries(options)) {
    if (!OPTION_NAMES.includes(key)) {
      throw new ConventionsError(
        `conventions({ i18nImages }) 没有选项 "${key}"：可用的选项是 ${OPTION_NAMES.join('、')}`,
      )
    }
    if (value !== undefined && (typeof value !== 'string' || value === '')) {
      throw new ConventionsError(`conventions({ i18nImages: { ${key} } }) 要写成非空字符串`)
    }
  }
}

export function i18nImagesPlugin(options: I18nImagesOptions): Plugin {
  validateI18nImagesOptions(options)
  return {
    name: 'ruleo:i18n-images',
    configResolved(config) {
      for (const warning of generateI18nImages(config.root, options).warnings)
        config.logger.warn(warning)
    },
    configureServer(server) {
      watchI18nImages(server, options)
    },
  }
}
