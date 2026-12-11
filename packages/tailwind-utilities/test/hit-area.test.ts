import { it, expect, describe } from 'vitest'

import { block, build } from './helpers.ts'

const INSET = 'inset: calc(var(--hit-y, 0px) * -1) calc(var(--hit-x, 0px) * -1);'

/** 类名对应的选择器：转义规则和 Tailwind 生成的一致（`.`、`[`、`(`、`:`、`!` 等前面加 `\`） */
function selectorOf(candidate: string): string {
  return `.${candidate.replaceAll(/[^\w-]/g, String.raw`\$&`)}`
}

describe('热区 hit-*', () => {
  it.each([
    // 数值沿用 spacing 刻度，支持小数刻度
    ['hit-x-2', { x: 'calc(var(--spacing) * 2)' }],
    ['hit-y-1.5', { y: 'calc(var(--spacing) * 1.5)' }],
    ['hit-4', { x: 'calc(var(--spacing) * 4)', y: 'calc(var(--spacing) * 4)' }],
    // 任意长度
    ['hit-x-[10px]', { x: '10px' }],
    ['hit-y-[2rem]', { y: '2rem' }],
    ['hit-[3px]', { x: '3px', y: '3px' }],
    // CSS 变量标明是长度时可以用
    ['hit-x-(length:--gap)', { x: 'var(--gap)' }],
    ['hit-y-[length:var(--gap)]', { y: 'var(--gap)' }],
  ] as const)(
    '%s 只设置自己方向的扩展量',
    async (candidate, expected: { x?: string; y?: string }) => {
      const declarations = block(await build([candidate]), `${selectorOf(candidate)}:after`)
      for (const axis of ['x', 'y'] as const) {
        const value = expected[axis]
        if (value === undefined) expect(declarations).not.toContain(`--hit-${axis}:`)
        else expect(declarations).toContain(`--hit-${axis}: ${value};`)
      }
    },
  )

  // 三个 @utility 除了扩展量完全相同、要一起改：每一个都检查一遍
  it.each(['hit-x-2', 'hit-y-2', 'hit-2'])('%s 的元素和 :after 规则', async (candidate) => {
    const css = await build([candidate])
    // 元素上只有 isolation：自成层叠上下文，:after 放在 z-index: -1，在元素的子元素下面，嵌套的按钮仍能点到。
    // 扩展量不写在元素上（子元素不会继承父元素的热区）；position 也不写在这里（优先级 0,1,0 会和 absolute 等类按生成顺序抢）
    expect(block(css, `.${candidate}`)).toBe('isolation: isolate;')
    // relative 写在 :where() 里、优先级为 0，元素原本的定位类能覆盖它
    expect(block(css, `:where(.${candidate})`)).toBe('position: relative;')
    const after = block(css, `.${candidate}:after`)
    // inset 两个变量都读：hit-x-* 和 hit-y-* 可以组合，各自只写自己的变量
    for (const declaration of [INSET, 'z-index: -1;', 'content: "";', 'position: absolute;']) {
      expect(after).toContain(declaration)
    }
  })

  describe.each(['hit-', 'hit-x-', 'hit-y-'])('%s* 认不出的写法不生成任何 CSS', (prefix) => {
    it.each([
      ['不是数字', 'foo'],
      ['不是 0.25 的倍数', '1.3'],
      ['任意值不是长度', '[red]'],
      // 文档里写明的限制：CSS 变量要标明是长度（见下一个用例），1px 写成任意长度 [1px]
      ['CSS 变量简写', '(--gap)'],
      ['CSS 变量没标明类型', '[var(--gap)]'],
      ['px', 'px'],
    ])('%s（%s）', async (_reason, value) => {
      expect(await build([`${prefix}${value}`])).toBe('')
    })
  })

  it.each(['hit', 'hit-x', 'hit-y'])('没有数值时不生成任何 CSS（%s）', async (candidate) => {
    expect(await build([candidate])).toBe('')
  })

  it('文档里写明的限制：hit-*! 连补上的 position: relative 也带 !important，会压过元素原本的定位', async () => {
    const css = await build(['hit-x-2!'])
    expect(block(css, `:where(${selectorOf('hit-x-2!')})`)).toBe('position: relative !important;')
  })

  it('debug-hit 只给热区加描边和底色，不改变热区范围', async () => {
    const declarations = block(await build(['debug-hit']), '.debug-hit:after')
    expect(declarations).toContain('outline: 1px dashed')
    expect(declarations).not.toContain('inset')
    expect(declarations).not.toContain('position')
  })

  it('完整输出', async () => {
    const css = await build([
      'hit-x-2',
      'hit-y-1.5',
      'hit-4',
      'hit-x-[10px]',
      'debug-hit',
      'md:hit-y-2',
    ])
    expect(css).toMatchSnapshot()
  })
})
