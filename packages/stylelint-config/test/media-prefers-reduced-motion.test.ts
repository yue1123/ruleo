/**
 * ruleo/media-prefers-reduced-motion：拦下 / 放行 / 自动修复。规则里每个例外都有一条放行用例。
 */

import { it, expect, describe } from 'vitest'

import { lint } from './helpers.ts'
import { defineConfig } from '../src/index.ts'
import { ruleName } from '../src/rules/media-prefers-reduced-motion.ts'

/** 只看本规则的报错行号 */
async function reported(
  code: string,
  filename = 'src/a.css',
  config = defineConfig(),
): Promise<number[]> {
  const { raw } = await lint(code, filename, { config })
  return raw.filter((warning) => warning.rule === ruleName).map((warning) => warning.line)
}

async function fixed(code: string): Promise<string> {
  const { output } = await lint(code, 'src/a.css', { fix: true })
  return output
}

const REDUCE = '@media (prefers-reduced-motion: reduce)'

describe('拦下', () => {
  it.each([
    ['transition', '.a {\n  transition: color 1s;\n}\n', [2]],
    ['animation', '.a {\n  animation: spin 1s;\n}\n', [2]],
    ['animation-name', '.a {\n  animation-name: spin;\n}\n', [2]],
    ['属性名大写', '.a {\n  TRANSITION: color 1s;\n}\n', [2]],
    [
      'reduce 里关掉的是别的选择器',
      `.a {\n  transition: color 1s;\n}\n${REDUCE} {\n  .b {\n    transition: none;\n  }\n}\n`,
      [2],
    ],
    [
      'reduce 里关掉的是别的属性',
      `.a {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a {\n    animation: none;\n  }\n}\n`,
      [2],
    ],
    [
      'reduce 里没有关掉，还另加了动画（两处都报）',
      `.a {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a {\n    transition: color 0.1s;\n  }\n}\n`,
      [2, 6],
    ],
    [
      'not 只否定了别的条件，整体仍是 reduce：里面加动画要报',
      '@media (prefers-reduced-motion: reduce) and (not (hover)) {\n  .a {\n    animation: pulse 1s;\n  }\n}\n',
      [3],
    ],
    ['reduce 里加动画', `${REDUCE} {\n  .a {\n    animation: pulse 1s infinite;\n  }\n}\n`, [3]],
    [
      'not (prefers-reduced-motion: reduce) 作用于没要求减弱的用户',
      `.a {\n  transition: color 1s;\n}\n@media not (prefers-reduced-motion: reduce) {\n  .a {\n    transition: none;\n  }\n}\n`,
      [2],
    ],
    [
      '分开写的 transition-duration',
      '.a {\n  transition-property: color;\n  transition-duration: 1s;\n}\n',
      [3],
    ],
    ['分开写的 animation-duration', '.a {\n  animation-duration: 2s;\n}\n', [2]],
    [
      '同一规则同一类只报一次',
      '.a {\n  animation-name: spin;\n  animation-duration: 1s;\n  transition: color 1s;\n}\n',
      [2, 4],
    ],
    [
      '只关掉了列表里的一部分选择器',
      `.a, .b {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a {\n    transition: none;\n  }\n}\n`,
      [2],
    ],
    [
      '非全局选择器的重置不算全局',
      `${REDUCE} {\n  .x * {\n    transition-duration: 0.01ms;\n  }\n}\n.a {\n  transition: color 1s;\n}\n`,
      [7],
    ],
    [
      '写在其他媒体查询里',
      '@media (min-width: 600px) {\n  .a {\n    transition: color 1s;\n  }\n}\n',
      [3],
    ],
    [
      'reduce 写在前面，按层叠规则后写的动画生效',
      `${REDUCE} {\n  .a {\n    transition: none;\n  }\n}\n.a {\n  transition: color 1s;\n}\n`,
      [7],
    ],
    [
      '规则里嵌套的 reduce 写在动画前面',
      `.a {\n  ${REDUCE} {\n    transition: none;\n  }\n\n  transition: color 1s;\n}\n`,
      [6],
    ],
    [
      '原声明带 !important，reduce 里关掉的不带',
      `.a {\n  transition: color 1s !important;\n}\n${REDUCE} {\n  .a {\n    transition: none;\n  }\n}\n`,
      [2],
    ],
    [
      '全局重置不带 !important，压不过类选择器',
      `${REDUCE} {\n  * {\n    transition: none;\n  }\n}\n.a {\n  transition: color 1s;\n}\n`,
      [7],
    ],
    [
      '全局重置带 !important，原声明也带：类选择器优先级更高',
      `${REDUCE} {\n  * {\n    transition: none !important;\n  }\n}\n.a {\n  transition: color 1s !important;\n}\n`,
      [7],
    ],
    [
      '简写里多项中有一项的时长超过 10ms',
      '.a {\n  transition: visibility 0s 1s, opacity 0.3s;\n}\n',
      [2],
    ],
    ['-webkit-transition', '.a {\n  -webkit-transition: color 1s;\n}\n', [2]],
    ['-webkit-animation', '.a {\n  -webkit-animation: spin 1s;\n}\n', [2]],
    [
      '-webkit- 前缀和无前缀的同一类只报一次',
      '.a {\n  -webkit-transition: color 1s;\n  transition: color 1s;\n}\n',
      [2],
    ],
  ])('%s', async (_, code, lines) => {
    expect(await reported(code)).toEqual(lines)
  })

  it('报错写明选择器、属性和改法', async () => {
    const { raw } = await lint('.a > .b {\n  transition: color 1s;\n}\n', 'src/a.css')
    expect(raw.find((warning) => warning.rule === ruleName)?.text).toMatchInlineSnapshot(
      `"".a > .b" 的 transition 在开启了「减弱动态效果」的系统里仍会播放：在 @media (prefers-reduced-motion: reduce) 里为同一选择器加上 transition: none，或把它写进 @media (prefers-reduced-motion: no-preference) (ruleo/media-prefers-reduced-motion)"`,
    )
  })

  it('.vue 的 <style> 也检查', async () => {
    const code =
      '<template><div /></template>\n<style scoped>\n.a {\n  transition: color 1s;\n}\n</style>\n'
    expect(await reported(code, 'src/a.vue')).toEqual([4])
  })
})

describe('拦下（SCSS）', () => {
  it.each([
    [
      '嵌套在别的父规则里关掉，不算关掉顶层同名选择器',
      `.p {\n  ${REDUCE} {\n    .b {\n      transition: none;\n    }\n  }\n}\n.b {\n  transition: color 1s;\n}\n`,
      [9],
    ],
    [
      '父选择器是列表，reduce 里只关掉了一项',
      `.a,\n.b {\n  &:hover {\n    transition: color 1s;\n  }\n}\n${REDUCE} {\n  .a:hover {\n    transition: none;\n  }\n}\n`,
      [4],
    ],
    [
      '媒体查询用了 SCSS 插值（解析不了）时照常检查',
      '@media #{$tablet} {\n  .a {\n    transition: color 1s;\n  }\n}\n',
      [3],
    ],
    [
      '@include 的内容块作用于外层选择器',
      '.a {\n  @include hover {\n    transition: color 1s;\n  }\n}\n',
      [3],
    ],
  ])('%s', async (_, code, lines) => {
    expect(await reported(code, 'src/a.scss')).toEqual(lines)
  })
})

describe('放行', () => {
  it.each([
    ['值为 none', '.a {\n  transition: none;\n}\n'],
    ['时长不超过 10ms', '.a {\n  transition: color 0s;\n  animation-duration: 0.01ms;\n}\n'],
    [
      'animation-name: none 关掉 animation',
      `.a {\n  animation: spin 1s;\n}\n${REDUCE} {\n  .a {\n    animation-name: none;\n  }\n}\n`,
    ],
    [
      'reduce 里用极短时长关掉',
      `.a {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a {\n    transition-duration: 0.01ms;\n  }\n}\n`,
    ],
    [
      '同一文件里的全局重置',
      `${REDUCE} {\n  *,\n  *::before,\n  *::after {\n    transition-duration: 0.01ms !important;\n    animation-duration: 0.01ms !important;\n  }\n}\n.a {\n  transition: color 1s;\n  animation: spin 1s;\n}\n`,
    ],
    [
      'not (prefers-reduced-motion: reduce) 里的动画等同 no-preference',
      '@media not (prefers-reduced-motion: reduce) {\n  .a {\n    transition: color 1s;\n  }\n}\n',
    ],
    [
      'not 只否定了别的条件，里面的 none 算作关掉',
      `.a {\n  transition: color 1s;\n}\n@media (prefers-reduced-motion: reduce) and (not (hover)) {\n  .a {\n    transition: none;\n  }\n}\n`,
    ],
    [
      'not screen and (prefers-reduced-motion: reduce) 等同 no-preference',
      '@media not screen and (prefers-reduced-motion: reduce) {\n  .a {\n    transition: color 1s;\n  }\n}\n',
    ],
    [
      '组合符两边的空格不同',
      `.a>.b {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a > .b {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '选择器里的注释不影响',
      `.a /* 卡片 */ .b {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a .b {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '属性选择器的引号里有逗号',
      `.a[title="x,y"] {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a[title="x,y"] {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '选择器列表全部关掉',
      `.a, .b {\n  transition: color 1s;\n}\n${REDUCE} {\n  .b,\n  .a {\n    transition: none;\n  }\n}\n`,
    ],
    [
      'reduce 里关掉了同一选择器',
      `.a {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a {\n    transition: none;\n  }\n}\n`,
    ],
    [
      'reduce 写在前面，但关掉的声明带 !important',
      `${REDUCE} {\n  .a {\n    transition: none !important;\n  }\n}\n.a {\n  transition: color 1s;\n}\n`,
    ],
    [
      '原声明带 !important，reduce 里关掉的也带',
      `.a {\n  transition: color 1s !important;\n}\n${REDUCE} {\n  .a {\n    transition: none !important;\n  }\n}\n`,
    ],
    [
      '简写里第二个时间是延迟，不是时长',
      '.a {\n  transition: visibility 0s 1s, opacity 0s;\n  animation: spin 0s 2s;\n}\n',
    ],
    [
      '-webkit- 前缀的写法，reduce 里用无前缀的关掉',
      `.a {\n  -webkit-transition: color 1s;\n}\n${REDUCE} {\n  .a {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '不带值的 (prefers-reduced-motion)',
      `.a {\n  transition: color 1s;\n}\n@media (prefers-reduced-motion) {\n  .a {\n    transition: none;\n  }\n}\n`,
    ],
    [
      'animation: none 同时关掉 animation-name',
      `.a {\n  animation-name: spin;\n}\n${REDUCE} {\n  .a {\n    animation: none;\n  }\n}\n`,
    ],
    [
      '选择器空白不同',
      `.a>.b {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a>.b {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '动画写在 no-preference 里',
      '@media (prefers-reduced-motion: no-preference) {\n  .a {\n    transition: color 1s;\n  }\n}\n',
    ],
    [
      '规则里直接嵌套 reduce',
      `.a {\n  transition: color 1s;\n\n  ${REDUCE} {\n    transition: none;\n  }\n}\n`,
    ],
    ['@keyframes 里的声明', '@keyframes spin {\n  from {\n    animation-name: x;\n  }\n}\n'],
  ])('%s', async (_, code) => {
    expect(await reported(code)).toEqual([])
  })

  it.each([
    ['@mixin 里的声明', '@mixin fade {\n  transition: opacity 1s;\n}\n'],
    ['插值选择器', '.a-#{$name} {\n  transition: opacity 1s;\n}\n'],
    ['占位符选择器', '%fade {\n  transition: opacity 1s;\n}\n'],
    [
      '嵌套的 &:hover，reduce 里写平铺的 .a:hover',
      `.a {\n  &:hover {\n    transition: color 1s;\n  }\n}\n${REDUCE} {\n  .a:hover {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '平铺的 .a:hover，reduce 里写嵌套的 &:hover',
      `.a:hover {\n  transition: color 1s;\n}\n${REDUCE} {\n  .a {\n    &:hover {\n      transition: none;\n    }\n  }\n}\n`,
    ],
    [
      'BEM 拼接 &__icon，reduce 里写 .card__icon',
      `.card {\n  &__icon {\n    animation: spin 1s;\n  }\n}\n${REDUCE} {\n  .card__icon {\n    animation: none;\n  }\n}\n`,
    ],
    [
      '父选择器是列表，reduce 里逐项平铺',
      `.a,\n.b {\n  &:hover {\n    transition: color 1s;\n  }\n}\n${REDUCE} {\n  .a:hover,\n  .b:hover {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '不带 & 的嵌套，reduce 里写后代选择器',
      `.p {\n  .b {\n    transition: color 1s;\n  }\n}\n${REDUCE} {\n  .p .b {\n    transition: none;\n  }\n}\n`,
    ],
    [
      '嵌套规则在 reduce 里按同样的嵌套路径关掉',
      `.p {\n  .b {\n    transition: color 1s;\n  }\n}\n${REDUCE} {\n  .p {\n    .b {\n      transition: none;\n    }\n  }\n}\n`,
    ],
  ])('SCSS：%s', async (_, code) => {
    expect(await reported(code, 'src/a.scss')).toEqual([])
  })

  it('使用方关闭后不检查', async () => {
    // eslint-disable-next-line unicorn/no-null -- stylelint 用 null 关闭规则
    const config = defineConfig({ rules: { [ruleName]: null } })
    expect(await reported('.a {\n  transition: color 1s;\n}\n', 'src/a.css', config)).toEqual([])
  })
})

describe('自动修复', () => {
  it('在规则后面补一段 reduce，同一规则缺的属性合并', async () => {
    expect(await fixed('.a {\n  transition: color 1s;\n  animation-name: spin;\n}\n'))
      .toMatchInlineSnapshot(`
        ".a {
          transition: color 1s;
          animation-name: spin;
        }

        @media (prefers-reduced-motion: reduce) {
          .a {
            transition: none;
            animation: none;
          }
        }
        "
      `)
  })

  it('嵌套规则按原缩进插在父规则里', async () => {
    expect(await fixed('.a {\n    .b {\n        animation: spin 1s;\n    }\n}\n'))
      .toMatchInlineSnapshot(`
        ".a {
            .b {
                animation: spin 1s;
            }

            @media (prefers-reduced-motion: reduce) {
                .b {
                    animation: none;
                }
            }
        }
        "
      `)
  })

  it('一行写完的规则用两个空格缩进', async () => {
    expect(await fixed('.a { transition: color 1s; }\n')).toMatchInlineSnapshot(`
      ".a { transition: color 1s; }

      @media (prefers-reduced-motion: reduce) {
        .a {
          transition: none;
        }
      }
      "
    `)
  })

  it('后面紧跟的 reduce 写法不同（冒号后没空格）也合并进去，不另建一段', async () => {
    const code =
      '.a {\n  transition: color 1s;\n}\n@media (prefers-reduced-motion:reduce) {\n  .a {\n    animation: none;\n  }\n}\n'
    expect(await fixed(code)).toMatchInlineSnapshot(`
      ".a {
        transition: color 1s;
      }
      @media (prefers-reduced-motion:reduce) {
        .a {
          animation: none;
          transition: none;
        }
      }
      "
    `)
  })

  it('原声明带 !important 时补的 none 也带（同一类里有一条带就带）', async () => {
    expect(await fixed('.a {\n  transition: color 1s;\n  transition-duration: 2s !important;\n}\n'))
      .toMatchInlineSnapshot(`
        ".a {
          transition: color 1s;
          transition-duration: 2s !important;
        }

        @media (prefers-reduced-motion: reduce) {
          .a {
            transition: none !important;
          }
        }
        "
      `)
  })

  // 补上的那条和原来的重复，declaration-block-no-duplicate-properties 的修复去掉了前面不生效的那条
  it('后面紧跟的 reduce 里只有不带 !important 的 none，压不过原声明，补一条带的', async () => {
    const code = `.a {\n  transition: color 1s !important;\n}\n${REDUCE} {\n  .a {\n    transition: none;\n  }\n}\n`
    expect(await fixed(code)).toMatchInlineSnapshot(`
      ".a {
        transition: color 1s !important;
      }
      @media (prefers-reduced-motion: reduce) {
        .a {
          transition: none !important;
        }
      }
      "
    `)
  })

  it.each([
    ['.a {\n  transition: color 1s;\n}\n.b {\n  animation: spin 1s;\n}\n'],
    ['.a {\n  transition: color 1s !important;\n}\n'],
    [`${REDUCE} {\n  .a {\n    transition: none;\n  }\n}\n.a {\n  transition: color 1s;\n}\n`],
    ['.a {\n  -webkit-animation: spin 1s;\n}\n'],
  ])('修复后再检查没有报错：%j', async (code) => {
    expect(await reported(await fixed(code))).toEqual([])
  })
})
