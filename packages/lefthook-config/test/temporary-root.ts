import path from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'

/**
 * 临时仓库的根目录，由 global-setup.ts 创建和删除。
 * 目录名带上本包路径的 hash：同一台机器上几个 git worktree 同时跑测试时，各用各的目录，
 * 不会被另一份测试的 global-setup 删掉正在用的仓库
 */
export const TEMP_ROOT = path.join(
  tmpdir(),
  `repo-lefthook-config-test-${createHash('sha256')
    .update(import.meta.dirname)
    .digest('hex')
    .slice(0, 8)}`,
)
