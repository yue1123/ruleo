/** 团队规则的解析、按工具渲染，以及有标记的区域怎么改（纯函数） */

import { it, expect, describe } from 'vitest'

import { editBlock } from '../../src/plugins/ai/blocks.ts'
import { parseFrontmatter } from '../../src/plugins/ai/frontmatter.ts'
import {
  parseRule,
  renderRule,
  rulesBlock,
  RULES_BLOCK_END,
  RULES_BLOCK_START,
} from '../../src/plugins/ai/rules.ts'

describe('frontmatter', () => {
  it.each([
    [
      '块列表',
      '---\npaths:\n  - \'src/**/*.ts\'\n  - "*.vue"\n---\n正文',
      ['src/**/*.ts', '*.vue'],
    ],
    ['列表不缩进', '---\npaths:\n- "src/**/*.ts"\n- b\ntitle: x\n---\n正文', ['src/**/*.ts', 'b']],
    [
      '行尾注释',
      '---\npaths: # 范围\n  - src/** # 源码\n  - "a # b/**" # c\n  - \'c#d\'\n---\n正文',
      ['src/**', 'a # b/**', 'c#d'],
    ],
    ['行内列表后面有注释', '---\npaths: ["a/**", "b #c"] # x\n---\n正文', ['a/**', 'b #c']],
    ['字符串后面有注释', '---\npaths: a/**, b # x\n---\n正文', ['a/**', 'b']],
    ['行内列表', '---\npaths: ["a/**", b]\n---\n正文', ['a/**', 'b']],
    ['逗号分隔的字符串', '---\npaths: src/**/*.ts, *.vue\n---\n正文', ['src/**/*.ts', '*.vue']],
    ['花括号里的逗号', '---\npaths: src/*.{ts,tsx}, "a,b"\n---\n正文', ['src/*.{ts,tsx}', 'a,b']],
    [
      '行内列表里的花括号和撇号',
      "---\npaths: [*.{a,b}, it's/c, d]\n---\n正文",
      ['*.{a,b}', "it's/c", 'd'],
    ],
    ['没加引号的 glob', '---\npaths: **/*.ts\n---\n正文', ['**/*.ts']],
    ['CRLF 和 BOM', '\u{FEFF}---\r\npaths:\r\n  - a\r\n---\r\n正文', ['a']],
  ])('paths：%s', (_name, source, paths) => {
    const rule = parseRule('x', source)
    expect(rule.paths).toEqual(paths)
    expect(rule.body).toBe('正文')
  })

  it('没有 frontmatter 时全文都是正文', () => {
    expect(parseFrontmatter('# 标题\n\n内容\n')).toEqual({ data: {}, body: '# 标题\n\n内容' })
  })

  it('字符串值去掉引号，注释行跳过', () => {
    const { data } = parseFrontmatter("---\n# 注释\nname: 'it''s'\ndescription: \"a: b\"\n---\n")
    expect(data).toEqual({ name: "it's", description: 'a: b' })
    const escaped = String.raw`---
description: "a \" # b" # c
name: it's # d
---
`
    expect(parseFrontmatter(escaped).data).toEqual({ description: 'a " # b', name: "it's" })
  })
})

describe('按工具渲染规则', () => {
  const scoped = parseRule(
    'style',
    "---\npaths:\n  - 'src/**/*.ts'\n  - '*.vue'\n---\n\n用 es-toolkit。\n",
  )
  const always = parseRule('commit', '提交信息用 Conventional Commits。\n')

  it('Claude Code：原样复制（它自己认 paths:）', () => {
    expect(renderRule('verbatim', scoped)).toEqual({
      fileName: 'style.md',
      content: "---\npaths:\n  - 'src/**/*.ts'\n  - '*.vue'\n---\n\n用 es-toolkit。\n",
    })
  })

  it('Cursor：.mdc，paths 换成 globs', () => {
    expect(renderRule('cursor', scoped)).toEqual({
      fileName: 'style.mdc',
      content: '---\nglobs: "src/**/*.ts, *.vue"\nalwaysApply: false\n---\n\n用 es-toolkit。\n',
    })
    expect(renderRule('cursor', always).content).toBe(
      '---\nalwaysApply: true\n---\n\n提交信息用 Conventional Commits。\n',
    )
  })

  it('Copilot：.instructions.md，applyTo 加引号（不然 ** 在 YAML 里是别名）', () => {
    expect(renderRule('copilot', scoped)).toEqual({
      fileName: 'style.instructions.md',
      content: '---\napplyTo: "src/**/*.ts,*.vue"\n---\n\n用 es-toolkit。\n',
    })
    expect(renderRule('copilot', always).content).toBe(
      '---\napplyTo: "**"\n---\n\n提交信息用 Conventional Commits。\n',
    )
  })

  it('Antigravity：有 paths 时由模型按说明判断，没有时一直生效', () => {
    expect(renderRule('antigravity', scoped).content).toBe(
      '---\ntrigger: model_decision\ndescription: "Applies when reading or editing files matching src/**/*.ts, *.vue"\n---\n\n用 es-toolkit。\n',
    )
    expect(renderRule('antigravity', always).content).toBe(
      '---\ntrigger: always_on\n---\n\n提交信息用 Conventional Commits。\n',
    )
  })

  it('AGENTS.md 的区域：全部规则拼成一段，带 paths 的前面写明管哪些文件', () => {
    expect(rulesBlock([always, scoped])).toBe(
      [
        RULES_BLOCK_START,
        '<!-- 由 pnpm ruleo ai pull 生成，不要手改：要改就改团队仓库里的 rules/ -->',
        '',
        '提交信息用 Conventional Commits。',
        '',
        'Applies to files matching: src/**/*.ts, *.vue',
        '用 es-toolkit。',
        '',
        RULES_BLOCK_END,
      ].join('\n'),
    )
  })

  it('没有规则、规则都是空的：没有区域', () => {
    expect(rulesBlock([])).toBeUndefined()
    expect(rulesBlock([parseRule('empty', '---\npaths: a\n---\n')])).toBeUndefined()
  })

  it('正文里写了标记：只有标记的那一行去掉，区域不会被截断', () => {
    const block = rulesBlock([parseRule('x', `前\n${RULES_BLOCK_END}\n后\n`)]) ?? ''
    expect(block.split(RULES_BLOCK_END)).toHaveLength(2)
    expect(block).toContain('前\n后')
  })
})

describe('有标记的区域', () => {
  const markers = { start: '<!-- s -->', end: '<!-- e -->' }
  const block = '<!-- s -->\n内容\n<!-- e -->'

  it('文件不存在：只有这一段', () => {
    expect(editBlock(undefined, block, markers)).toEqual({ kind: 'edited', text: `${block}\n` })
  })

  it('没有区域：加在末尾，隔一个空行', () => {
    expect(editBlock('# 项目\n\n说明\n', block, markers)).toEqual({
      kind: 'edited',
      text: `# 项目\n\n说明\n\n${block}\n`,
    })
  })

  it('已有区域：只替换区域里面，前后一个字节都不动', () => {
    const text = '前\n\n<!-- s -->\n旧\n<!-- e -->\n\n后  \n'
    expect(editBlock(text, block, markers)).toEqual({
      kind: 'edited',
      text: `前\n\n${block}\n\n后  \n`,
    })
  })

  it('同样的内容再改一次，结果不变', () => {
    const once = editBlock('说明\n', block, markers)
    if (once.kind !== 'edited') throw new Error('应当改成功')
    expect(editBlock(once.text, block, markers)).toEqual(once)
  })

  it('删掉区域：连同多出来的空行，原来的内容原样回来', () => {
    const original = '# 项目\n\n说明\n'
    const added = editBlock(original, block, markers)
    if (added.kind !== 'edited') throw new Error('应当改成功')
    expect(editBlock(added.text, undefined, markers)).toEqual({ kind: 'edited', text: original })
    expect(editBlock(`${block}\n`, undefined, markers)).toEqual({ kind: 'edited', text: '' })
    expect(editBlock('a\n\n<!-- s -->\nx\n<!-- e -->\n\nb\n', undefined, markers)).toEqual({
      kind: 'edited',
      text: 'a\n\nb\n',
    })
  })

  it.each([
    ['只有开始', '<!-- s -->\n内容\n'],
    ['只有结束', '内容\n<!-- e -->\n'],
    ['顺序反了', '<!-- e -->\n<!-- s -->\n'],
    ['重复', `${block}\n${block}\n`],
  ])('标记坏了（%s）：不动', (_name, text) => {
    expect(editBlock(text, block, markers)).toEqual({ kind: 'malformed' })
    expect(editBlock(text, undefined, markers)).toEqual({ kind: 'malformed' })
  })
})
