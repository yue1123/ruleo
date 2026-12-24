/**
 * 热区、多语言图片类名写错时的报错（src/rules/unknown-class-message.ts）。
 *
 * 第二组真实运行 ESLint：包装依赖插件报错时带的 `data.className`，插件升级改了格式时，
 * 报错会退回成英文的 "Unknown class detected"，这里会失败。
 */

import { it, expect, describe } from 'vitest'

import { runEslint } from './helpers.ts'
import { hitAreaMessage, i18nImageMessage } from '../src/rules/unknown-class-message.ts'

const FORMAT_CHANGED =
  '报错退回成了插件原来的英文提示：better-tailwindcss 报错时带的 data.className 变了，照新的格式改 src/rules/unknown-class-message.ts 的 withClassMessages'

const VALUE_HINT = '数值的写法同 padding / margin（p-*、m-*）'

describe('hitAreaMessage', () => {
  it.each([
    ['hit-x-1.3', `热区类名 hit-x-1.3 无效：${VALUE_HINT}，如 hit-x-2、hit-x-[10px]`],
    ['!hit-x-0.3', `热区类名 !hit-x-0.3 无效：${VALUE_HINT}，如 hit-x-2、hit-x-[10px]`],
    ['md:hit-y-foo', `热区类名 md:hit-y-foo 无效：${VALUE_HINT}，如 hit-y-2、hit-y-[10px]`],
    ['hover:hit-[red]', `热区类名 hover:hit-[red] 无效：${VALUE_HINT}，如 hit-2、hit-[10px]`],
    ['hit-2.1', `热区类名 hit-2.1 无效：${VALUE_HINT}，如 hit-2、hit-[10px]`],
    ['hit-x', `热区类名 hit-x 无效：${VALUE_HINT}，如 hit-x-2、hit-x-[10px]`],
    ['hit-z-2', '热区类名 hit-z-2 无效：方向只有 hit-x-*（左右）、hit-y-*（上下），四周用 hit-*'],
    [
      'hit-x-2',
      '热区类名 hit-x-2 无效：Tailwind 生成不出这个类，检查 CSS 入口有没有引入 @ruleo/tailwind-utilities',
    ],
  ])('%s', (className, expected) => {
    expect(hitAreaMessage(className)).toBe(expected)
  })
})

describe('真实运行：热区类名的报错换成了中文提示', () => {
  it.each(['tailwind/hit-area.tsx', 'tailwind/HitArea.vue'])('%s', async (file) => {
    const diagnostics = await runEslint(file)
    const unknown = diagnostics.filter((d) => d.rule === 'better-tailwindcss/no-unknown-classes')
    expect(unknown.length).toBeGreaterThan(0)
    for (const diagnostic of unknown) {
      expect(diagnostic.message, FORMAT_CHANGED).toMatch(/^热区类名 \S+ 无效：/)
    }
  })
})

describe('真实运行：多语言图片类名的报错换成了中文提示', () => {
  it('tailwind/i18n-image.tsx', async () => {
    const diagnostics = await runEslint('tailwind/i18n-image.tsx')
    const unknown = diagnostics.filter((d) => d.rule === 'better-tailwindcss/no-unknown-classes')
    expect(
      unknown.map((d) => d.message),
      FORMAT_CHANGED,
    ).toEqual([i18nImageMessage('bg-i18n-baner')])
  })
})
