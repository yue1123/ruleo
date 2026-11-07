import { tmpdir } from 'node:os'
import path from 'node:path'

/** 临时仓库的根目录，由 global-setup.ts 创建和删除 */
export const TEMP_ROOT = path.join(tmpdir(), 'repo-lefthook-config-test')
