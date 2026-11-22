import { createColors } from 'picocolors'
import { it, expect, describe } from 'vitest'

import { formatMissingImages } from '../src/features/i18n-images/warning.ts'

const plain = createColors(false)

describe('formatMissingImages', () => {
  it('开头汇总，目录在前、单链目录合并，语言之间空一行，目录不写结尾的 /', () => {
    const warning = formatMissingImages(
      [
        {
          files: [
            'badge.svg',
            'checkout/pay/fail.png',
            'checkout/pay/success.png',
            'empty-state.png',
            'home/feature-1.webp',
          ],
          lang: 'en',
        },
        { files: ['checkout/pay/fail.png'], lang: 'ja' },
        { files: ['logo.svg', 'checkout/pay/fail.png', 'checkout/coupon.png'], lang: 'zh-TW' },
      ],
      'src/assets/i18n',
      'zh',
      plain,
    )
    expect(warning).toBe(
      [
        '[ruleo:i18n-images] en 缺 5 张，ja 缺 1 张，zh-TW 缺 3 张，这些语言下显示默认语言 zh 的图：',
        'src/assets/i18n',
        '├─ en',
        '│  ├─ checkout/pay',
        '│  │  ├─ fail.png',
        '│  │  └─ success.png',
        '│  ├─ home/feature-1.webp',
        '│  ├─ badge.svg',
        '│  └─ empty-state.png',
        '│',
        '├─ ja',
        '│  └─ checkout/pay/fail.png',
        '│',
        '└─ zh-TW',
        '   ├─ checkout',
        '   │  ├─ pay/fail.png',
        '   │  └─ coupon.png',
        '   └─ logo.svg',
      ].join('\n'),
    )
  })

  it('没有缺图时返回 undefined', () => {
    expect(formatMissingImages([], 'src/assets/i18n', 'zh', plain)).toBeUndefined()
  })

  it('上色：连线变暗、语言加粗、文件名标黄（合并的路径只给文件名上色），目录、根目录不上色，分隔行只有连线', () => {
    const colors = createColors(true)
    const warning = formatMissingImages(
      [
        { files: ['home/hero.png', 'home/feature.png'], lang: 'en' },
        { files: ['checkout/pay/fail.png'], lang: 'zh-TW' },
      ],
      'src/assets/i18n',
      'zh',
      colors,
    )
    const lines = warning?.split('\n') ?? []
    expect(lines[0]).toBe(
      `[ruleo:i18n-images] ${colors.bold('en')} 缺 2 张，${colors.bold('zh-TW')} 缺 1 张，这些语言下显示默认语言 zh 的图：`,
    )
    expect(lines[1]).toBe('src/assets/i18n')
    expect(lines[2]).toBe(`${colors.dim('├─ ')}${colors.bold('en')}`)
    expect(lines[3]).toBe(`${colors.dim('│  └─ ')}home`)
    expect(lines[4]).toBe(`${colors.dim('│     ├─ ')}${colors.yellow('feature.png')}`)
    expect(lines[6]).toBe(colors.dim('│'))
    expect(lines[8]).toBe(`${colors.dim('   └─ ')}checkout/pay/${colors.yellow('fail.png')}`)
  })
})
