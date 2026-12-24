/**
 * 本包自己的约定里靠人记会漏的几条：自定义规则要有测试和样例，引入的外部模块要注明来源，
 * 工具函数库的限制对静态和动态导入范围一致。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import { pluginCustomRules } from '../src/rules/index.ts'
import { PKG_ROOT, FIXTURES_DIR, createEslint, EXPECT_MARKER } from './helpers.ts'

/** 样例里所有 `expect:` 标记点名的规则 */
function expectedRules(): Set<string> {
  const files = readdirSync(FIXTURES_DIR, { recursive: true, encoding: 'utf8' }).filter(
    (file) =>
      /\.(?:[cm]?[jt]sx?|vue)$/.test(file) && !file.split(path.sep).includes('node_modules'),
  )
  const rules = files.flatMap((file) =>
    readFileSync(path.join(FIXTURES_DIR, file), 'utf8')
      .split('\n')
      .flatMap((line) => EXPECT_MARKER.exec(line)?.groups?.rules?.split(',') ?? []),
  )
  return new Set(rules.map((rule) => rule.trim()))
}

describe.each(Object.keys(pluginCustomRules.rules ?? {}))('自定义规则 ruleo/%s', (name) => {
  it('有单元测试', () => {
    expect(
      existsSync(path.join(PKG_ROOT, 'test', `${name}.test.ts`)),
      `新建 test/${name}.test.ts：规则里的每个判断（哪些算、哪些不算）和报错位置各写用例`,
    ).toBe(true)
  })

  it('有违规样例', () => {
    expect(
      expectedRules().has(`ruleo/${name}`),
      `在 test/fixtures/ 里加一处违规的写法，上一行写 // expect: ruleo/${name}（模板里写 <!-- expect: ruleo/${name} -->），expectations.test.ts 才会真实运行这条规则`,
    ).toBe(true)
  })
})

describe('src/modules.ts', () => {
  it('每个引入的外部模块都注明源码地址', () => {
    const lines = readFileSync(path.join(PKG_ROOT, 'src/modules.ts'), 'utf8').split('\n')
    const missing = lines.filter((line, index) => {
      if (!line.startsWith('export ')) return false
      const comment =
        lines[index - 1] === ' */' ? lines.slice(lines.lastIndexOf('/**', index), index) : []
      return comment.every((text) => !/@see https?:\/\/\S+/.test(text))
    })
    expect(
      missing,
      '在这些 export 上面写一段注释：一句话说这个模块管什么，再加一行 @see 源码地址（查规则的实现时用）',
    ).toEqual([])
  })
})

describe('工具函数库的限制（src/configs/project.ts）', () => {
  /** 这条 import 语句有没有被拦下（静态的由 no-restricted-imports 拦，动态的由 no-restricted-syntax 拦） */
  async function isRestricted(code: string): Promise<boolean> {
    const filePath = path.join(FIXTURES_DIR, 'restricted-imports.ts')
    const [result] = await createEslint(false).lintText(code, { filePath })
    return (result?.messages ?? []).some((message) =>
      /no-restricted-(?:imports|syntax)$/.test(message.ruleId ?? ''),
    )
  }

  it.each([
    ['lodash', true],
    ['lodash-es', true],
    ['underscore', true],
    ['ramda', true],
    ['lodash/debounce', true],
    ['lodash-es/debounce', true],
    ['lodash.debounce', true],
    ['es-toolkit/compat', true],
    ['es-toolkit/compat/debounce', true],
    ['es-toolkit', false],
    ['es-toolkit/array', false],
  ])('%s：静态导入和动态导入一样处理', async (name, restricted) => {
    expect(
      {
        static: await isRestricted(`import { debounce } from '${name}'\n\nexport { debounce }\n`),
        dynamic: await isRestricted(`export const loaded = await import('${name}')\n`),
      },
      '两处的范围要一致：静态的在 no-restricted-imports 的 paths / patterns 里，动态的在 RESTRICTED_DYNAMIC_IMPORTS 的选择器里',
    ).toEqual({ static: restricted, dynamic: restricted })
  })
})
