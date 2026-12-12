import type { CliError } from '../errors.ts'
import type { Result } from '../../api/command.ts'

interface Base {
  /** 命令名，或单项的全名 `组命令.单项` */
  name: string
  plugin: string
  durationMs: number
}

/** 跑完的一项：通过，或发现了问题（`result.ok` 是 false） */
export interface Finished extends Base {
  status: 'issues' | 'ok'
  result: Result
}

/** 这一项本身出错了：模块加载失败、抛了异常、返回值不对。只出现在组命令里，其他单项照常给出结果 */
export interface Failed extends Base {
  status: 'error'
  error: CliError
}

export type Outcome = Failed | Finished
