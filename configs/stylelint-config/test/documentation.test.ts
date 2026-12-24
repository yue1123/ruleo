/**
 * 文档站里手写的规则清单要和代码对得上。读的是包以外的文件，turbo 的缓存靠本包 turbo.json 里的 inputs 跟着失效。
 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

import { projectConfig } from '../src/configs/project.ts'
import { ruleName as reducedMotion } from '../src/rules/media-prefers-reduced-motion.ts'

const RULESET = 'docs/reference/stylelint/ruleset.md'

/** 「对官方规则的调整」一节的表格里，每行第一格写的规则名 */
function documentedAdjustments(): string[] {
  const page = readFileSync(path.resolve(import.meta.dirname, '../../..', RULESET), 'utf8')
  const [, section = ''] = /\{#adjustments\}\n(.*?)\n## /s.exec(page) ?? []
  return section
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .flatMap((line) =>
      Array.from((line.split('|', 2)[1] ?? '').matchAll(/`([^`]+)`/g), ([, name]) => name!),
    )
}

it('「对官方规则的调整」表里的规则就是 project.ts 调整的那些', () => {
  const adjusted = Object.keys(projectConfig.rules ?? {}).filter((name) => name !== reducedMotion)
  expect(
    documentedAdjustments().toSorted((a, b) => a.localeCompare(b)),
    `${RULESET}#adjustments 的表和 src/configs/project.ts 对不上：改了一边就同步另一边（表里写调整和原因），README 里「对官方规则的调整」一句也跟着改`,
  ).toEqual(adjusted.toSorted((a, b) => a.localeCompare(b)))
})
