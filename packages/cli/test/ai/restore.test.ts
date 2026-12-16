/* eslint-disable no-template-curly-in-string -- 示例里的 ${变量} 是原样的文字，不是模板字符串 */

/** 推回团队用到的两个纯函数：把工具里改过的规则还原成团队的写法，找密钥 */

import { it, expect, describe } from 'vitest'

import { findSecrets } from '../../src/plugins/ai/secrets.ts'
import { restoreRule } from '../../src/plugins/ai/restore.ts'
import { parseRule, renderRule } from '../../src/plugins/ai/rules.ts'

const FORMATS = ['verbatim', 'cursor', 'copilot', 'antigravity'] as const

const BASE = [
  '---',
  '# 负责人：小王',
  'owner: web',
  'paths:',
  "  - 'src/**/*.{ts,tsx}'",
  '  - docs/**',
  'title: 样式',
  '---',
  '',
  '',
  '第一段。',
  '',
].join('\n')

function written(format: (typeof FORMATS)[number], base: string) {
  return renderRule(format, parseRule('rule', base)).content
}

describe('还原规则', () => {
  it.each(FORMATS)('%s：没改过的还原后一个字节都不差', (format) => {
    for (const base of [BASE, '正文\n', '---\npaths: a/**, b/**\n---\n正文', '\n\n正文\n\n\n']) {
      const restored = restoreRule(format, written(format, base), base)
      const expected = format === 'verbatim' && !base.endsWith('\n') ? `${base}\n` : base
      expect('source' in restored && restored.source.trimEnd()).toBe(expected.trimEnd())
    }
  })

  it.each(FORMATS)('%s：只改正文，frontmatter 里别的字段、注释都在', (format) => {
    const text = written(format, BASE).replace('第一段。', '第一段。\n\n---\n\n第二段。')
    expect(restoreRule(format, text, BASE)).toEqual({
      source: BASE.replace('第一段。', '第一段。\n\n---\n\n第二段。'),
    })
  })

  it('团队那份是 CRLF、带 BOM 的：写回去还是那样', () => {
    const base = `\u{FEFF}${BASE.replaceAll('\n', '\r\n')}`
    for (const format of FORMATS) {
      const text = written(format, base).replace('第一段。', '改了。')
      expect(restoreRule(format, text, base)).toEqual({
        source: base.replace('第一段。', '改了。'),
      })
    }
  })

  it.each([
    ['cursor', 'globs: src/**/*.{js,ts}, lib/**\nalwaysApply: false'],
    ['cursor', 'description:\nglobs: ["src/**/*.{js,ts}", "lib/**"]\nalwaysApply: false'],
    ['copilot', "applyTo: 'src/**/*.{js,ts},lib/**'"],
  ] as const)('%s 改了匹配范围：换掉 paths:，别的不动', (format, header) => {
    expect(restoreRule(format, `---\n${header}\n---\n\n第一段。\n`, BASE)).toEqual({
      source: BASE.replace(
        "  - 'src/**/*.{ts,tsx}'\n  - docs/**",
        '  - "src/**/*.{js,ts}"\n  - "lib/**"',
      ),
    })
  })

  it.each([
    ['列表不缩进', 'paths:\n- "src/**"\n- docs/**\ntitle: x', 'title: x'],
    [
      '列表中间有空行和注释',
      'paths:\n  - a\n\n# 说明\n  - b\n\n# 标题\ntitle: x',
      '\n# 标题\ntitle: x',
    ],
    ['只有 paths:', 'paths:\n- a', undefined],
  ])('团队的 paths: %s：旧的整段换掉', (_name, header, rest) => {
    const base = `---\n${header}\n---\n\n正文\n`
    const text = '---\nglobs: lib/**\nalwaysApply: false\n---\n\n正文\n'
    expect(restoreRule('cursor', text, base)).toEqual({
      source: `---\npaths:\n  - "lib/**"\n${rest === undefined ? '' : `${rest}\n`}---\n\n正文\n`,
    })
  })

  it('改成对全部文件生效：去掉 paths:；frontmatter 空了就整段去掉', () => {
    const text = '---\nalwaysApply: true\n---\n\n第一段。\n'
    const restored = restoreRule('cursor', text, BASE)
    expect(restored).toEqual({
      source: BASE.replace("paths:\n  - 'src/**/*.{ts,tsx}'\n  - docs/**\n", ''),
    })
    expect(restoreRule('cursor', text, '---\npaths: [a]\n---\n\n第一段。\n')).toEqual({
      source: '第一段。\n',
    })
  })

  it('还原不了的说明到哪里改', () => {
    const cases = [
      ['cursor', '---\ndescription: 写样式时用\nalwaysApply: false\n---\n\nx\n'],
      ['cursor', '---\nalwaysApply: false\n---\n\nx\n'],
      ['copilot', '---\napplyTo: "**"\nexcludeAgent: code-review\n---\n\nx\n'],
      ['antigravity', '---\ntrigger: glob\nglobs: "*.ts"\n---\n\nx\n'],
    ] as const
    for (const [format, text] of cases) {
      for (const base of [BASE, undefined]) {
        expect(restoreRule(format, text, base), text).toHaveProperty('problem')
      }
    }
  })

  it('新建的规则', () => {
    expect(
      restoreRule('cursor', '---\nglobs: "*.ts"\nalwaysApply: false\n---\n\nx\n', undefined),
    ).toEqual({ source: '---\npaths:\n  - "*.ts"\n---\n\nx\n' })
    expect(restoreRule('copilot', '---\napplyTo: "**"\n---\n\nx\n', undefined)).toEqual({
      source: 'x\n',
    })
    expect(restoreRule('antigravity', 'x\n', undefined)).toEqual({ source: 'x\n' })
    expect(restoreRule('verbatim', BASE, undefined)).toEqual({ source: BASE })
  })
})

describe('找密钥', () => {
  // 拼起来写：这个文件自己不能被提交前的密钥检查拦下
  const random = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0'
  const pem = (body: string) => ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ') + body

  it.each([
    ['私钥', pem(`\n${random}${random}\n`)],
    ['私钥', pem(String.raw`\n${random}${random}\n`)],
    ['AWS 的 access key', ['AKIA', 'ABCDEFGH12345678'].join('')],
    ['GitHub token', ['ghp', random].join('_')],
    ['GitLab token', ['glpat', random].join('-')],
    ['npm token', ['npm', random.slice(0, 36)].join('_')],
    ['Slack token', ['xoxb', random].join('-')],
    ['Google API key', ['AIza', random.slice(0, 35)].join('')],
    ['Stripe key', ['sk', 'live', random].join('_')],
    ['OpenAI、Anthropic 的 API key', ['sk', 'ant', random].join('-')],
    ['JWT', ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0In0', random].join('.')],
    ['Bearer token', `Authorization: Bearer ${random}`],
    ['带密码的连接串', ['postgres://admin', `${random}@db.internal/app`].join(':')],
  ])('%s', (kind, secret) => {
    const found = findSecrets(`第一行\n第二行\n${secret}\n`)
    expect(found).toEqual([{ kind, line: 3, text: expect.any(String) as string }])
  })

  it('占位的、示例的不算', () => {
    const text = [
      'Authorization: Bearer ${GITHUB_TOKEN_FOR_DOCS_1}',
      'Authorization: Bearer YOUR_ACCESS_TOKEN_GOES_HERE',
      ['postgres://user', 'password@db.internal/app'].join(':'),
      ['postgres://postgres', 's3cret@localhost:5432/app'].join(':'),
      'https://me:${TOKEN}@git.corp/x.git',
      'sk-your-api-key-goes-right-here',
      pem(' 开头的就是私钥，不要提交。'),
      'https://example.com/a:b@c',
    ].join('\n')
    expect(findSecrets(text)).toEqual([])
  })
})
