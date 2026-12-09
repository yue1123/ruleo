import { it, expect, describe } from 'vitest'

import { block, build } from './helpers.ts'

const INSET = 'inset: calc(var(--hit-y, 0px) * -1) calc(var(--hit-x, 0px) * -1);'

describe('热区 hit-*', () => {
  it('hit-x-* 只设置左右扩展量，数值沿用 spacing 刻度', async () => {
    const declarations = block(await build(['hit-x-2']), '.hit-x-2:after')
    expect(declarations).toContain('--hit-x: calc(var(--spacing) * 2);')
    expect(declarations).not.toContain('--hit-y:')
    expect(declarations).toContain('position: absolute;')
    expect(declarations).toContain('content: "";')
    expect(declarations).toContain(INSET)
  })

  it('hit-y-* 只设置上下扩展量，支持小数刻度', async () => {
    const declarations = block(await build(['hit-y-1.5']), String.raw`.hit-y-1\.5:after`)
    expect(declarations).toContain('--hit-y: calc(var(--spacing) * 1.5);')
    expect(declarations).not.toContain('--hit-x:')
  })

  it('hit-* 同时设置四周', async () => {
    const declarations = block(await build(['hit-4']), '.hit-4:after')
    expect(declarations).toContain('--hit-x: calc(var(--spacing) * 4);')
    expect(declarations).toContain('--hit-y: calc(var(--spacing) * 4);')
  })

  it('支持任意长度', async () => {
    const css = await build(['hit-x-[10px]', 'hit-y-[2rem]', 'hit-[3px]'])
    expect(block(css, String.raw`.hit-x-\[10px\]:after`)).toContain('--hit-x: 10px;')
    expect(block(css, String.raw`.hit-y-\[2rem\]:after`)).toContain('--hit-y: 2rem;')
    const both = block(css, String.raw`.hit-\[3px\]:after`)
    expect(both).toContain('--hit-x: 3px;')
    expect(both).toContain('--hit-y: 3px;')
  })

  it('CSS 变量标明是长度时可以用', async () => {
    const css = await build(['hit-x-(length:--gap)', 'hit-y-[length:var(--gap)]'])
    expect(block(css, String.raw`.hit-x-\(length\:--gap\):after`)).toContain('--hit-x: var(--gap);')
    expect(block(css, String.raw`.hit-y-\[length\:var\(--gap\)\]:after`)).toContain(
      '--hit-y: var(--gap);',
    )
  })

  it('扩展量写在 :after 上而不是元素上，子元素不会继承父元素的热区', async () => {
    const css = await build(['hit-x-2', 'hit-y-3', 'hit-4'])
    for (const selector of ['.hit-x-2', '.hit-y-3', '.hit-4']) {
      expect(block(css, selector)).not.toContain('--hit-')
      expect(block(css, `${selector}:after`)).toContain('--hit-')
    }
  })

  it.each(['hit-x-2', 'hit-y-2', 'hit-2'])(
    '%s 给元素补上 relative，但写在 :where() 里、优先级为 0，元素原本的定位类能覆盖它',
    async (candidate) => {
      const css = await build([candidate])
      expect(block(css, `:where(.${candidate})`)).toBe('position: relative;')
      // 元素自身的规则里不能有 position：那样优先级是 0,1,0，会和 absolute 等类按生成顺序抢
      expect(block(css, `.${candidate}`)).not.toContain('position')
    },
  )

  it('元素自成层叠上下文、热区放在 z-index: -1：在元素的子元素下面，嵌套的按钮仍能点到', async () => {
    const css = await build(['hit-x-2'])
    expect(block(css, '.hit-x-2')).toBe('isolation: isolate;')
    expect(block(css, '.hit-x-2:after')).toContain('z-index: -1;')
  })

  it('hit-x-* 和 hit-y-* 可以组合：各自只写自己的变量，inset 两个变量都读', async () => {
    const css = await build(['hit-x-2', 'hit-y-3'])
    expect(block(css, '.hit-x-2:after')).toContain(INSET)
    expect(block(css, '.hit-y-3:after')).toContain(INSET)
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
    expect(block(css, String.raw`:where(.hit-x-2\!)`)).toBe('position: relative !important;')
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
