/** 所有临时仓库都建在同一个目录下，测试结束后统一删除（并发测试里逐个清理容易漏） */
import { rmSync, mkdirSync } from 'node:fs'

import { TEMP_ROOT } from './temporary-root.ts'

export function setup(): void {
  rmSync(TEMP_ROOT, { force: true, recursive: true })
  mkdirSync(TEMP_ROOT, { recursive: true })
}

export function teardown(): void {
  rmSync(TEMP_ROOT, { force: true, recursive: true })
}
