/**
 * info 的排版：按显示宽度对齐、折行。
 * 中文折在哪个词上随 Node 自带的分词词典，这里断言的是不随它变的性质：不超宽、内容不丢、标点和半角词的位置。
 */

import { it, expect, describe } from 'vitest'

import { displayWidth } from './helpers.ts'
import { wrapText, wrapWords, LINE_WIDTH, formatTable } from '../../src/plugins/info/layout.ts'

const SENTENCES = [
  '入口文件：从它出发引用不到的文件会被报成没用的代码；只有它能加载 mocks/，而且只能在 import.meta.env.DEV 的判断里动态 import',
  '接口 mock（MSW），不属于任何一层：业务代码不能引用它，msw 只在这里和测试文件里用，它自己只能引用 api、types、utils',
  '只放纯 TS 逻辑：不放 JSX 文件（.tsx / .jsx），也不引用 JSX 文件；Context 和 Provider 放 hooks/',
  '@tanstack/react-query 只在这里用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx',
]
const WIDTHS = [24, 31, 40, 57]

describe('wrapText', () => {
  it('放得下就是一行，空的也给一行', () => {
    expect(wrapText('纯函数', 40)).toEqual(['纯函数'])
    expect(wrapText('', 40)).toEqual([''])
  })

  it('每行不超过给的宽度，折行只去掉断开处的空格，内容不丢', () => {
    for (const sentence of SENTENCES) {
      for (const width of WIDTHS) {
        const lines = wrapText(sentence, width)
        expect(lines.length).toBeGreaterThan(1)
        for (const line of lines) {
          expect(displayWidth(line)).toBeLessThanOrEqual(width)
          expect(line).toBe(line.trim())
        }
        expect(lines.join('').replaceAll(' ', '')).toBe(sentence.replaceAll(' ', ''))
      }
    }
  })

  it('标点不落在行首，左括号不落在行尾', () => {
    for (const sentence of SENTENCES) {
      // 一格一格地试：总有宽度让断点正好落在标点旁边
      for (let width = 8; width <= 60; width += 1) {
        for (const line of wrapText(sentence, width)) {
          expect(line).not.toMatch(/^[，。；：、）]/u)
          expect(line).not.toMatch(/（$/u)
        }
      }
    }
  })

  it('连着的半角字符（命令、路径、英文单词）不拆开：比宽度还长时自己占一行', () => {
    const lines = wrapText('只能在 import.meta.env.DEV 的判断里动态 import', 12)
    expect(lines).toContain('import.meta.env.DEV')
    expect(lines.at(-1)).toMatch(/import$/u)
  })

  it('中文按词折：不把一个词拆到两行', () => {
    // 按字折的话，12 格正好把「引用」从中间断开
    expect(wrapText('它自己只能引用', 12)).toEqual(['它自己只能', '引用'])
  })
})

describe('wrapWords', () => {
  it('词不拆开，同一行的词之间用给的分隔符', () => {
    expect(wrapWords(['src/api/', 'src/services/', 'src/stores/'], 26, '  ')).toEqual([
      'src/api/  src/services/',
      'src/stores/',
    ])
    expect(wrapWords(['dev', 'build'], 80, ' ')).toEqual(['dev build'])
    expect(wrapWords([], 80, ' ')).toEqual([''])
  })
})

describe('formatTable', () => {
  it('按显示宽度对齐（汉字占两格），行尾不留空格', () => {
    expect(
      formatTable(
        [
          ['api', 'src/api/', '请求函数'],
          ['stores', 'src/stores/（还没建）', 'Pinia store'],
          ['types', 'src/types/', ''],
        ],
        { indent: 2 },
      ),
    ).toBe(
      [
        '  api     src/api/               请求函数',
        '  stores  src/stores/（还没建）  Pinia store',
        '  types   src/types/',
      ].join('\n'),
    )
  })

  it(`最后一列放不下时折行，续行和这一列对齐，整行不超过 ${String(LINE_WIDTH)} 格`, () => {
    const scripts = Array.from({ length: 30 }, (_, index) => `script:${String(index)}`).join(' ')
    const lines = formatTable(
      [
        ['.', scripts],
        ['packages/app', 'dev build'],
      ],
      { indent: 4 },
    ).split('\n')
    expect(lines.length).toBeGreaterThan(3)
    expect(lines[0]).toMatch(/^ {4}\. {13}script:0 script:1 /u)
    // 续行从第二列的位置开始：缩进 4 + 第一列 12 + 间隔 2
    const continued = lines.slice(1, -1)
    for (const line of continued) expect(line).toMatch(/^ {18}script:\d+/u)
    expect(lines.at(-1)).toBe('    packages/app  dev build')
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(LINE_WIDTH)
  })

  it('前面的列太宽、最后一列剩不下多少时：最后一列换到下一行，多缩进两格，自己再按宽度折', () => {
    const wide = `${'src/'.repeat(17)}composables/`
    const lines = formatTable(
      [
        ['composables', wide, '组合式函数，业务逻辑'],
        ['api', 'src/api/', ''],
      ],
      { indent: 4 },
    ).split('\n')
    expect(lines).toEqual([
      `    composables  ${wide}`,
      '      组合式函数，业务逻辑',
      // 最后一列是空的就不多出一行
      '    api          src/api/',
    ])
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(LINE_WIDTH)
  })

  it('颜色在对齐之后加：每列按自己的函数上色，补的空格不上色', () => {
    const table = formatTable(
      [
        ['api', '请求函数'],
        ['stores', 'Pinia store'],
      ],
      { indent: 2, paint: [(cell) => `<${cell}>`, undefined] },
    )
    expect(table).toBe(['  <api>     请求函数', '  <stores>  Pinia store'].join('\n'))
  })

  it('空的格子不上色：行尾不留空格，也不留只有颜色码的格子', () => {
    const mark = (cell: string): string => `<${cell}>`
    expect(
      formatTable(
        [
          ['packages/ui', '@x/ui', 'react'],
          ['packages/lint', '@x/lint', ''],
        ],
        { indent: 2, paint: [undefined, undefined, mark] },
      ),
    ).toBe(['  packages/ui    @x/ui    <react>', '  packages/lint  @x/lint'].join('\n'))
  })
})
