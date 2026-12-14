/**
 * 内置插件列表。内置插件和外部插件的注册方式完全一样，每个插件一个目录 `src/plugins/<名字>/`，
 * 只能引用公开入口 `src/index.ts`，彼此不互相 import（eslint.config.ts 守着）。
 *
 * 排在前面的先注册：`check` 的单项按这个顺序执行和输出。
 * 按实施方案还要加入：explain / info（阶段 3）、sync（阶段 4）。
 */

import type { Plugin } from '../index.ts'

import { check } from './check/index.ts'
import { turboDiscover } from './turbo-discover/index.ts'

export const BUILTIN_PLUGINS: Plugin[] = [check(), turboDiscover()]
