/**
 * 扫描 → 生成 → 写文件。内容没变时不写文件；图片删光后旧的生成文件还在时报错，不自动删除：
 * CSS 入口里的 `@import` 要人一起去掉。
 */

import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

import type { ResolvedI18nImagesOptions } from './options.ts'

import { collectImages } from './scan.ts'
import { formatMissingImages } from './warning.ts'
import { ConventionsError } from '../../shared/errors.ts'
import { toPosix, writeGeneratedFile } from '../../shared/files.ts'
import { renderCss, renderModule, GENERATED_MARK } from './render.ts'

export interface GenerateResult {
  /** 写了哪些生成文件（相对项目根目录）；内容都没变时是空数组 */
  written: string[]
  /** 其他语言缺图的警告（多行的目录树），没有缺图时是 `undefined` */
  warning: string | undefined
}

/** 旧的生成文件还在（只认带生成标记的，使用方自己的同名文件不算） */
function isGenerated(file: string): boolean {
  return existsSync(file) && readFileSync(file, 'utf8').includes(GENERATED_MARK)
}

export function generateI18nImages(
  root: string,
  options: ResolvedI18nImagesOptions,
): GenerateResult {
  const { defaultLang, dir, css, ts } = options
  const relativeDirectory = toPosix(path.normalize(dir)).replace(/\/$/, '')
  const set = collectImages(path.resolve(root, dir), relativeDirectory, defaultLang)
  const cssFile = path.resolve(root, css)
  const tsFile = path.resolve(root, ts)
  if (set === undefined) {
    // 图片删光了但旧的生成文件还在：它们引用着已删除的图片，构建会报一个看不出原因的「找不到文件」
    const stale = [
      { name: css, file: cssFile },
      { name: ts, file: tsFile },
    ]
      .filter(({ file }) => isGenerated(file))
      .map(({ name }) => name)
    if (stale.length > 0) {
      throw new ConventionsError(
        `${relativeDirectory} 下已经没有多语言图片，删掉旧的生成文件 ${stale.join('、')}，并去掉 CSS 入口里对它的 @import；还要用的话把图片放回 ${relativeDirectory}/<语言>/`,
      )
    }
    return { warning: undefined, written: [] }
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
  return {
    warning: formatMissingImages(set.missing, relativeDirectory, set.defaultLangLabel),
    written,
  }
}
