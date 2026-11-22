// 由 @ruleo/vite-config 根据 src/assets/i18n 生成，不要手改：增删图片后运行 pnpm dev 或 pnpm build 更新

// prettier-ignore
const URLS: Partial<Record<string, string>> = import.meta.glob([
  './assets/i18n/fr/badge.svg',
  './assets/i18n/ja/badge.svg',
  './assets/i18n/zh/badge.svg',
  './assets/i18n/en/banner.svg',
  './assets/i18n/fr/banner.svg',
  './assets/i18n/ja/banner.svg',
  './assets/i18n/ko/banner.svg',
  './assets/i18n/zh/banner.svg',
  './assets/i18n/zh-TW/banner.svg',
], { eager: true, query: '?url', import: 'default' })

// prettier-ignore
const IMAGES: Record<I18nImageName, Partial<Record<string, string>>> = {
  'badge': {
    'fr': URLS['./assets/i18n/fr/badge.svg'],
    'ja': URLS['./assets/i18n/ja/badge.svg'],
    'zh': URLS['./assets/i18n/zh/badge.svg'],
  },
  'banner': {
    'en': URLS['./assets/i18n/en/banner.svg'],
    'fr': URLS['./assets/i18n/fr/banner.svg'],
    'ja': URLS['./assets/i18n/ja/banner.svg'],
    'ko': URLS['./assets/i18n/ko/banner.svg'],
    'zh': URLS['./assets/i18n/zh/banner.svg'],
    'zh-tw': URLS['./assets/i18n/zh-TW/banner.svg'],
  },
}

/** 多语言图片的名字：src/assets/i18n/<语言>/ 下的文件名（子目录用 - 连接） */
// prettier-ignore
export type I18nImageName = 'badge' | 'banner'

/**
 * 多语言图片在某个语言下的地址，给 `<img src>` 用；背景图不用它，写类名 `bg-i18n-<名字>`。
 * `lang` 传当前语言（如 vue-i18n 的 `locale.value`、i18next 的 `i18n.language`），匹配规则和 CSS 的 `:lang()` 相同：
 * `en-US` 先找 en-us，再找 en，都没有时用默认语言 zh 的图；`zh_CN` 这种下划线写法也认。
 * @param name - 图片名
 * @param lang - 当前语言
 * @returns 图片地址
 */
// prettier-ignore
export function i18nImage(name: I18nImageName, lang: string): string {
  const urls = IMAGES[name]
  const parts = lang.toLowerCase().replaceAll('_', '-').split('-')
  while (parts.length > 0) {
    const key = parts.join('-')
    const url = Object.hasOwn(urls, key) ? urls[key] : undefined
    if (url !== undefined) return url
    parts.pop()
  }
  return urls['zh'] ?? ''
}
