/** 认 agent 的环境变量有两份：这里一份，@ruleo/lefthook-config 的脚本里一份（sh，没法引用）。改了一边另一边也要改 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

import { PACKAGE_ROOT } from './helpers.ts'
import { AGENT_VARIABLES } from '../src/core/io.ts'

it('和 risky-paths.sh 认的是同一份', () => {
  const file = path.join(PACKAGE_ROOT, '../../configs/lefthook-config/src/scripts/risky-paths.sh')
  const [condition = ''] = /^ *\[ -n "\$\{AI_AGENT:-\}.*$/mu.exec(readFileSync(file, 'utf8')) ?? []
  const names = Array.from(condition.matchAll(/\$\{(\w+):-\}/gu), ([, name]) => name)
  expect(names).toEqual(AGENT_VARIABLES)
})
