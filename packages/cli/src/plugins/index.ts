/**
 * 内置插件列表。内置插件和外部插件的注册方式完全一样，每个插件一个目录 `src/plugins/<名字>/`，
 * 只能引用公开入口 `src/index.ts`，彼此不互相 import（eslint.config.ts 守着）。
 *
 * 排在前面的先注册：帮助里命令按这个顺序列出，`check` 里别的插件加的子命令也按这个顺序执行和输出。
 * 按实施方案还要加入：explain（阶段 3）；阶段 4 的 sync 由 ai 取代。
 */

import type { Plugin } from '../index.ts'

import { ai } from './ai/index.ts'
import { bug } from './bug/index.ts'
import { run } from './run/index.ts'
import { info } from './info/index.ts'
import { i18n } from './i18n/index.ts'
import { check } from './check/index.ts'
import { create } from './create/index.ts'
import { generate } from './generate/index.ts'
import { dependencies } from './deps/index.ts'
import { templates } from './templates/index.ts'
import { completion } from './completion/index.ts'
import { selfUpdate } from './self-update/index.ts'
import { turboDiscover } from './turbo-discover/index.ts'

export const BUILTIN_PLUGINS: Plugin[] = [
  check(),
  info(),
  turboDiscover(),
  run(),
  dependencies(),
  i18n(),
  create(),
  generate(),
  templates(),
  ai(),
  selfUpdate(),
  completion(),
  bug(),
]
