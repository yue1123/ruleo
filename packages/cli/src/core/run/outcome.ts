import type { CliError } from '../errors.ts'
import type { Result } from '../../api/command.ts'

interface Base {
  /** 全名：命令名，或 `命令 子命令` */
  name: string
  plugin: string
  durationMs: number
}

/** 跑完的一条：通过，或发现了问题（`result.ok` 是 false） */
export interface Finished extends Base {
  status: 'issues' | 'ok'
  result: Result
}

/** 这一条本身出错了：模块加载失败、抛了异常、返回值不对。只在一次可以执行几条时出现，其他的照常给出结果 */
export interface Failed extends Base {
  status: 'error'
  error: CliError
}

export type Outcome = Failed | Finished
