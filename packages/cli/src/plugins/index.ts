/**
 * 内置插件列表。内置插件和外部插件的注册方式完全一样，每个插件一个目录 `src/plugins/<名字>/`，
 * 只能引用公开入口 `src/index.ts`，彼此不互相 import（eslint.config.ts 守着）。
 *
 * 按实施方案陆续加入：turbo-discover（阶段 1）、check 的各单项（阶段 2）、explain / info（阶段 3）、sync（阶段 4）。
 */

import type { Plugin } from '../index.ts'

import { check } from './check/index.ts'

export const BUILTIN_PLUGINS: Plugin[] = [check()]
