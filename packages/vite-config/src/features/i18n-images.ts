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
 * dev 启动和 build 时各生成一次（不监听目录，增删图片后重启 dev）；内容没变时不写文件。
 * 某个语言缺图时回退到默认语言并警告，默认语言缺图直接报错。
 * 图片删光后旧的生成文件还在时报错（它们还引用着已删除的图片），不自动删除：CSS 入口里的 `@import` 要人一起去掉。
 */

import type { Logger, Plugin } from 'vite'

import path from 'node:path'
import {
  statSync,
  mkdirSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'

import { ConventionsError } from '../errors.ts'

export interface I18nImagesOptions {
  /**
   * 默认语言（图片目录下的一个语言目录名，如 `'zh'`）：`:root` 上用它的图，其他语言缺图时也回退到它。
   * 图片目录存在时必填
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

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg']

/** 语言目录名：BCP 47 语言标签（`zh`、`en`、`zh-TW`、`zh-Hant-TW`），和 `<html lang>`、`:lang()` 用同一种写法 */
const LANG = /^[A-Za-z]{2,3}(?:-[\dA-Za-z]{2,8})*$/

/** 图片名（子目录用 `-` 连接后）：小写字母、数字和单个 `-`，直接用作类名和变量名 */
const NAME = /^[\da-z]+(?:-[\da-z]+)*$/

/** 按码点排序，结果不随系统语言变化 */
function compareStrings(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

function toPosix(file: string): string {
  return file.split(path.sep).join('/')
}

/** 名字 → 图片文件的绝对路径 */
type LangImages = Map<string, string>

/** 一个语言目录下的所有图片；名字是去掉扩展名的相对路径，子目录用 `-` 连接（`home/banner.png` → `home-banner`） */
function scanLang(langDirectory: string, lang: string, relativeDirectory: string): LangImages {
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
      // statSync 跟随符号链接：链接到别处的子目录（monorepo 里共用的图片）也当目录扫描
      if (statSync(file).isDirectory()) {
        walk(file)
        continue
      }
      const relative = toPosix(path.relative(langDirectory, file))
      const extension = path.extname(entry.name).toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(extension)) {
        throw new ConventionsError(
          `多语言图片目录里只能放图片，移走 ${relativeDirectory}/${lang}/${relative}：支持的格式是 ${IMAGE_EXTENSIONS.join('、')}`,
        )
      }
      const name = relative.slice(0, -extension.length).replaceAll('/', '-')
      if (!NAME.test(name)) {
        throw new ConventionsError(
          `多语言图片 ${relativeDirectory}/${lang}/${relative} 要改名：文件名和子目录名只能用小写字母、数字和 -（名字会用作类名 bg-i18n-${name}）`,
        )
      }
      const existing = images.get(name)
      if (existing !== undefined) {
        throw new ConventionsError(
          `多语言图片重名，删掉或改名其中一张：${relativeDirectory}/${lang}/ 下的 ${toPosix(path.relative(langDirectory, existing))} 和 ${relative} 都叫 ${name}`,
        )
      }
      images.set(name, file)
    }
  }
  walk(langDirectory)
  return images
}

/**
 * 只差大小写的两个语言目录（`zh-TW` 和 `zh-tw`）：`:lang()` 和 `i18nImage` 都不区分大小写，它们是同一个语言。
 * 大小写敏感的文件系统（Linux CI）上才会同时存在
 */
export function findCaseCollision(langs: Iterable<string>): [string, string] | undefined {
  const seen = new Map<string, string>()
  for (const lang of langs) {
    const same = seen.get(lang.toLowerCase())
    if (same !== undefined) return [same, lang]
    seen.set(lang.toLowerCase(), lang)
  }
  return undefined
}

/** 语言 → 图片；语言目录按码点排序（`zh` 在 `zh-TW` 前面，更具体的语言排在后面、覆盖前面的） */
function scan(directory: string, relativeDirectory: string): Map<string, LangImages> {
  const langs = new Map<string, LangImages>()
  const entries = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .toSorted((a, b) => compareStrings(a.name, b.name))
  for (const entry of entries) {
    if (!statSync(path.join(directory, entry.name)).isDirectory()) {
      throw new ConventionsError(
        `图片要放进语言目录里：把 ${relativeDirectory}/${entry.name} 移到 ${relativeDirectory}/<语言>/ 下（如 ${relativeDirectory}/zh/${entry.name}）`,
      )
    }
    if (!LANG.test(entry.name)) {
      throw new ConventionsError(
        `语言目录 ${relativeDirectory}/${entry.name} 要改名：用 <html lang> 的写法（BCP 47 语言标签），如 zh、en、zh-TW`,
      )
    }
    langs.set(entry.name, scanLang(path.join(directory, entry.name), entry.name, relativeDirectory))
  }
  const collision = findCaseCollision(langs.keys())
  if (collision) {
    throw new ConventionsError(
      `语言目录 ${relativeDirectory}/${collision[0]} 和 ${relativeDirectory}/${collision[1]} 只差大小写，是同一个语言：合并成一个目录`,
    )
  }
  return langs
}

export interface I18nImageSet {
  defaultLang: string
  /** 所有语言里出现过的图片名，按码点排序 */
  names: string[]
  langs: Map<string, LangImages>
}

/**
 * 读取并检查图片目录；目录不存在、或者里面没有一张图片时返回 `undefined`（写了 defaultLang 时报错）。
 * 默认语言缺图报错（没有可以回退的图），其他语言缺图通过 `warn` 提示。
 */
export function collectImages(
  directory: string,
  relativeDirectory: string,
  defaultLang: string | undefined,
  warn: (message: string) => void,
): I18nImageSet | undefined {
  if (!existsSync(directory)) {
    if (defaultLang !== undefined) {
      throw new ConventionsError(
        `多语言图片目录 ${relativeDirectory} 不存在：按 ${relativeDirectory}/<语言>/<名字>.png 放图片，或用 conventions({ i18nImages: { dir: '...' } }) 指向实际的目录`,
      )
    }
    return undefined
  }
  if (!statSync(directory).isDirectory()) {
    throw new ConventionsError(
      `多语言图片目录 ${relativeDirectory} 是一个文件，不是目录：用 conventions({ i18nImages: { dir: '...' } }) 指向放语言目录的那个目录`,
    )
  }
  const langs = scan(directory, relativeDirectory)
  const langNames: string[] = []
  const allNames = new Set<string>()
  for (const [lang, images] of langs) {
    langNames.push(lang)
    for (const name of images.keys()) allNames.add(name)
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
  const available = langNames.join('、')
  if (defaultLang === undefined) {
    throw new ConventionsError(
      `有多语言图片目录 ${relativeDirectory}，要写明默认语言：conventions({ i18nImages: { defaultLang: '${langNames[0] ?? 'zh'}' } })`,
      [`可选的语言：${available}`],
    )
  }
  const fallback = langs.get(defaultLang)
  if (fallback === undefined) {
    throw new ConventionsError(
      `默认语言 ${defaultLang} 没有图片目录：新建 ${relativeDirectory}/${defaultLang}/，或把 defaultLang 改成已有的语言（${available}）`,
    )
  }
  const names = [...allNames].toSorted(compareStrings)
  const missingDefault = names.filter((name) => !fallback.has(name))
  if (missingDefault.length > 0) {
    throw new ConventionsError(
      `默认语言 ${defaultLang} 缺少多语言图片 ${missingDefault.join('、')}：在 ${relativeDirectory}/${defaultLang}/ 下补上（其他语言缺图时会回退到默认语言，默认语言不能缺）`,
    )
  }
  for (const [lang, images] of langs) {
    const missing = names.filter((name) => !images.has(name))
    if (missing.length > 0) {
      warn(
        `[ruleo:i18n-images] ${relativeDirectory}/${lang}/ 缺少 ${missing.join('、')}，这个语言下显示默认语言 ${defaultLang} 的图`,
      )
    }
  }
  return { defaultLang, names, langs }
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
  const posix = relative.split(platform.sep).join('/')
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

function header(relativeDirectory: string, comment: (line: string) => string): string {
  return comment(
    `${GENERATED_MARK}${relativeDirectory} 生成，不要手改：增删图片后运行 pnpm dev 或 pnpm build 更新`,
  )
}

export function renderCss(set: I18nImageSet, cssFile: string, relativeDirectory: string): string {
  const block = (selector: string, images: LangImages): string => {
    const declarations = set.names
      .filter((name) => images.has(name))
      .map((name) => `  --i18n-${name}: ${`url(${relativeUrl(cssFile, images.get(name)!)})`};`)
    return `${selector} {\n${declarations.join('\n')}\n}\n`
  }
  const blocks = [block(':root', set.langs.get(set.defaultLang)!)]
  for (const [lang, images] of set.langs) {
    if (lang !== set.defaultLang && images.size > 0)
      blocks.push(block(`:root:lang(${lang})`, images))
  }
  const utilities = set.names.map(
    (name) => `@utility bg-i18n-${name} {\n  background-image: var(--i18n-${name});\n}\n`,
  )
  return [
    header(relativeDirectory, (line) => `/* ${line} */`),
    `/* 背景图写 bg-i18n-<名字>，按 <html lang> 切换；某个语言没有的图显示默认语言 ${set.defaultLang} 的 */`,
    '',
    [...blocks, ...utilities].join('\n'),
  ].join('\n')
}

export function renderModule(set: I18nImageSet, tsFile: string, relativeDirectory: string): string {
  const files: string[] = []
  for (const images of set.langs.values()) {
    for (const name of set.names) {
      const file = images.get(name)
      if (file !== undefined) files.push(file)
    }
  }
  const entries = set.names.map((name) => {
    const urls = [...set.langs]
      .filter(([, images]) => images.has(name))
      .map(([lang, images]) => {
        return `    '${lang.toLowerCase()}': URLS['${relativeUrl(tsFile, images.get(name)!)}'],`
      })
    return `  '${name}': {\n${urls.join('\n')}\n  },`
  })
  return [
    header(relativeDirectory, (line) => `// ${line}`),
    '',
    // 用 glob 而不是 new URL(…, import.meta.url)：后者在 SSR 里得到 file:// 地址；也不用逐个 import，免得受使用方的 import 排序规则影响
    '// prettier-ignore',
    'const URLS: Partial<Record<string, string>> = import.meta.glob([',
    ...files.map((file) => `  '${relativeUrl(tsFile, file)}',`),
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
    `  return urls['${set.defaultLang.toLowerCase()}'] ?? ''`,
    '}',
    '',
  ].join('\n')
}

function writeGenerated(file: string, content: string): void {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
  } catch (error) {
    throw new ConventionsError(
      `无法写入多语言图片的生成文件 ${file}：检查路径和权限，或用 conventions({ i18nImages: { css: '...', ts: '...' } }) 换个位置`,
      [String(error)],
    )
  }
}

function isGenerated(file: string): boolean {
  return existsSync(file) && readFileSync(file, 'utf8').includes(GENERATED_MARK)
}

export function generateI18nImages(
  root: string,
  options: I18nImagesOptions,
  logger: Pick<Logger, 'warn'>,
): void {
  const {
    defaultLang,
    dir: imageDirectory = 'src/assets/i18n',
    css = 'src/i18n-images.css',
    ts = 'src/i18n-images.ts',
  } = options
  const relativeDirectory = toPosix(path.normalize(imageDirectory)).replace(/\/$/, '')
  const set = collectImages(
    path.resolve(root, imageDirectory),
    relativeDirectory,
    defaultLang,
    (message) => {
      logger.warn(message)
    },
  )
  const cssFile = path.resolve(root, css)
  const tsFile = path.resolve(root, ts)
  if (set === undefined) {
    // 图片删光了但旧的生成文件还在：它们引用着已删除的图片，构建会报一个看不出原因的「找不到文件」
    const stale = [css, ts].filter((file) => isGenerated(path.resolve(root, file)))
    if (stale.length > 0) {
      throw new ConventionsError(
        `${relativeDirectory} 下已经没有多语言图片，删掉旧的生成文件 ${stale.join('、')}，并去掉 CSS 入口里对它的 @import；还要用的话把图片放回 ${relativeDirectory}/<语言>/`,
      )
    }
    return
  }
  writeGenerated(cssFile, renderCss(set, cssFile, relativeDirectory))
  writeGenerated(tsFile, renderModule(set, tsFile, relativeDirectory))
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
      generateI18nImages(config.root, options, config.logger)
    },
  }
}
