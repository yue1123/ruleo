/**
 * 扫描图片目录：检查语言目录名、图片格式和名字，得到每个语言有哪些图片。
 * 某个语言缺图时记一条警告（回退到默认语言），默认语言缺图直接报错。
 */

import type { Dirent } from 'node:fs'

import path from 'node:path'
import { statSync, readdirSync, realpathSync } from 'node:fs'

import type { MissingImages } from './warning.ts'

import { DEFAULT_LANG } from './options.ts'
import { ConventionsError } from '../../shared/errors.ts'
import { toPosix, compareStrings } from '../../shared/files.ts'

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg']

/** 语言目录名：BCP 47 语言标签（`zh`、`en`、`zh-TW`、`zh-Hant-TW`），和 `<html lang>`、`:lang()` 用同一种写法 */
const LANG = /^[A-Za-z]{2,3}(?:-[\dA-Za-z]{2,8})*$/

/** 图片名（子目录用 `-` 连接后）：小写字母、数字和单个 `-`，直接用作类名和变量名 */
const NAME = /^[\da-z]+(?:-[\da-z]+)*$/

/** 名字 → 图片文件的绝对路径 */
export type LangImages = Map<string, string>

interface LangDirectory {
  /** 目录名原样（`zh-TW`），写进报错和 `:lang()` */
  directory: string
  images: LangImages
}

export interface I18nImageSet {
  /** 小写的默认语言 */
  defaultLang: string
  /** 默认语言按使用方写的大小写（没写时是 `DEFAULT_LANG`），用在给人看的提示里 */
  defaultLangLabel: string
  /** 所有语言里出现过的图片名，按码点排序 */
  names: string[]
  /** 小写的语言 → 语言目录 */
  langs: Map<string, LangDirectory>
  /** 其他语言缺的图，由调用方用 `formatMissingImages` 排版、决定什么时候打印 */
  missing: MissingImages[]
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

/**
 * 读取并检查图片目录；目录不存在、或者里面没有一张图片时返回 `undefined`（明确写了 defaultLang 时报错）。
 * `defaultLang` 是使用方写的值，没写时是 `undefined`、按 `zh` 处理：区分开来，没用这个功能的项目才不会报错。
 * 默认语言缺图报错（没有可以回退的图），其他语言缺图记进 `missing`。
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
  const defaultImages = langs.get(defaultKey)
  if (defaultImages === undefined) {
    const fallback =
      defaultLang === undefined ? `（没写 defaultLang 时默认是 ${DEFAULT_LANG}）` : ''
    const directories = Array.from(langs.values(), ({ directory: name }) => name)
    throw new ConventionsError(
      `默认语言 ${lang} 没有图片目录${fallback}：新建 ${relativeDirectory}/${lang}/，或用 conventions({ i18nImages: { defaultLang: '${directories[0] ?? DEFAULT_LANG}' } }) 改成已有的语言（${directories.join('、')}）`,
    )
  }
  const names = [...allNames].toSorted(compareStrings)
  const defaultMissing = names.filter((image) => !defaultImages.images.has(image))
  if (defaultMissing.length > 0) {
    throw new ConventionsError(
      `默认语言 ${lang} 缺少多语言图片 ${defaultMissing.join('、')}：在 ${relativeDirectory}/${defaultImages.directory}/ 下补上（其他语言缺图时会回退到默认语言，默认语言不能缺）`,
    )
  }
  // 缺的图按默认语言里的路径列出（`home/hero.png`），对着默认语言的目录就知道该放什么
  const defaultDirectory = path.join(directory, defaultImages.directory)
  const missing: MissingImages[] = []
  for (const [key, { directory: name, images }] of langs) {
    if (key === defaultKey) continue
    const files = [...defaultImages.images]
      .filter(([image]) => !images.has(image))
      .map(([, file]) => toPosix(path.relative(defaultDirectory, file)))
    if (files.length > 0) missing.push({ files, lang: name })
  }
  return { defaultLang: defaultKey, defaultLangLabel: lang, langs, missing, names }
}
