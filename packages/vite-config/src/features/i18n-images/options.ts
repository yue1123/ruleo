/**
 * 多语言图片的选项：类型、默认值和校验。
 */

import { ConventionsError } from '../../shared/errors.ts'
import { assertKnownOptions } from '../../shared/options.ts'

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

/** 补上默认值的选项；`defaultLang` 保留使用方写的原值，没写时是 `undefined`（见 `collectImages`） */
export interface ResolvedI18nImagesOptions {
  defaultLang: string | undefined
  dir: string
  css: string
  ts: string
}

/** 没写 defaultLang 时的默认语言 */
export const DEFAULT_LANG = 'zh'

/** 插件名，也是终端日志和浏览器错误浮层里的前缀 */
export const PLUGIN_NAME = 'ruleo:i18n-images'

/** 子选项名写错（如 `defaultLocale`）、值不是字符串时直接报错，不静默忽略；通过后补上默认值 */
export function resolveI18nImagesOptions(options: I18nImagesOptions): ResolvedI18nImagesOptions {
  assertKnownOptions('conventions({ i18nImages })', options, ['defaultLang', 'dir', 'css', 'ts'])
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && (typeof value !== 'string' || value === '')) {
      throw new ConventionsError(`conventions({ i18nImages: { ${key} } }) 要写成非空字符串`)
    }
  }
  return {
    defaultLang: options.defaultLang,
    dir: options.dir ?? 'src/assets/i18n',
    css: options.css ?? 'src/i18n-images.css',
    ts: options.ts ?? 'src/i18n-images.ts',
  }
}
