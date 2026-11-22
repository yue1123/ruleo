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
  './assets/i18n/en/checkout/coupon.svg',
  './assets/i18n/fr/checkout/coupon.svg',
  './assets/i18n/ja/checkout/coupon.svg',
  './assets/i18n/ko/checkout/coupon.svg',
  './assets/i18n/zh/checkout/coupon.svg',
  './assets/i18n/fr/checkout/pay/fail.svg',
  './assets/i18n/ko/checkout/pay/fail.svg',
  './assets/i18n/zh/checkout/pay/fail.svg',
  './assets/i18n/fr/checkout/pay/success.svg',
  './assets/i18n/ja/checkout/pay/success.svg',
  './assets/i18n/ko/checkout/pay/success.svg',
  './assets/i18n/zh/checkout/pay/success.svg',
  './assets/i18n/fr/empty-state.svg',
  './assets/i18n/ja/empty-state.svg',
  './assets/i18n/ko/empty-state.svg',
  './assets/i18n/zh/empty-state.svg',
  './assets/i18n/fr/home/feature-1.svg',
  './assets/i18n/ja/home/feature-1.svg',
  './assets/i18n/ko/home/feature-1.svg',
  './assets/i18n/zh/home/feature-1.svg',
  './assets/i18n/fr/home/feature-2.svg',
  './assets/i18n/ja/home/feature-2.svg',
  './assets/i18n/ko/home/feature-2.svg',
  './assets/i18n/zh/home/feature-2.svg',
  './assets/i18n/en/home/hero.svg',
  './assets/i18n/fr/home/hero.svg',
  './assets/i18n/ja/home/hero.svg',
  './assets/i18n/ko/home/hero.svg',
  './assets/i18n/zh/home/hero.svg',
  './assets/i18n/en/logo.svg',
  './assets/i18n/fr/logo.svg',
  './assets/i18n/ja/logo.svg',
  './assets/i18n/ko/logo.svg',
  './assets/i18n/zh/logo.svg',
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
  'checkout-coupon': {
    'en': URLS['./assets/i18n/en/checkout/coupon.svg'],
    'fr': URLS['./assets/i18n/fr/checkout/coupon.svg'],
    'ja': URLS['./assets/i18n/ja/checkout/coupon.svg'],
    'ko': URLS['./assets/i18n/ko/checkout/coupon.svg'],
    'zh': URLS['./assets/i18n/zh/checkout/coupon.svg'],
  },
  'checkout-pay-fail': {
    'fr': URLS['./assets/i18n/fr/checkout/pay/fail.svg'],
    'ko': URLS['./assets/i18n/ko/checkout/pay/fail.svg'],
    'zh': URLS['./assets/i18n/zh/checkout/pay/fail.svg'],
  },
  'checkout-pay-success': {
    'fr': URLS['./assets/i18n/fr/checkout/pay/success.svg'],
    'ja': URLS['./assets/i18n/ja/checkout/pay/success.svg'],
    'ko': URLS['./assets/i18n/ko/checkout/pay/success.svg'],
    'zh': URLS['./assets/i18n/zh/checkout/pay/success.svg'],
  },
  'empty-state': {
    'fr': URLS['./assets/i18n/fr/empty-state.svg'],
    'ja': URLS['./assets/i18n/ja/empty-state.svg'],
    'ko': URLS['./assets/i18n/ko/empty-state.svg'],
    'zh': URLS['./assets/i18n/zh/empty-state.svg'],
  },
  'home-feature-1': {
    'fr': URLS['./assets/i18n/fr/home/feature-1.svg'],
    'ja': URLS['./assets/i18n/ja/home/feature-1.svg'],
    'ko': URLS['./assets/i18n/ko/home/feature-1.svg'],
    'zh': URLS['./assets/i18n/zh/home/feature-1.svg'],
  },
  'home-feature-2': {
    'fr': URLS['./assets/i18n/fr/home/feature-2.svg'],
    'ja': URLS['./assets/i18n/ja/home/feature-2.svg'],
    'ko': URLS['./assets/i18n/ko/home/feature-2.svg'],
    'zh': URLS['./assets/i18n/zh/home/feature-2.svg'],
  },
  'home-hero': {
    'en': URLS['./assets/i18n/en/home/hero.svg'],
    'fr': URLS['./assets/i18n/fr/home/hero.svg'],
    'ja': URLS['./assets/i18n/ja/home/hero.svg'],
    'ko': URLS['./assets/i18n/ko/home/hero.svg'],
    'zh': URLS['./assets/i18n/zh/home/hero.svg'],
  },
  'logo': {
    'en': URLS['./assets/i18n/en/logo.svg'],
    'fr': URLS['./assets/i18n/fr/logo.svg'],
    'ja': URLS['./assets/i18n/ja/logo.svg'],
    'ko': URLS['./assets/i18n/ko/logo.svg'],
    'zh': URLS['./assets/i18n/zh/logo.svg'],
  },
}

/** 多语言图片的名字：src/assets/i18n/<语言>/ 下的文件名（子目录用 - 连接） */
// prettier-ignore
export type I18nImageName = 'badge' | 'banner' | 'checkout-coupon' | 'checkout-pay-fail' | 'checkout-pay-success' | 'empty-state' | 'home-feature-1' | 'home-feature-2' | 'home-hero' | 'logo'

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
