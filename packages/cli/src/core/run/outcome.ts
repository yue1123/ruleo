import type { CliError } from '../errors.ts'
import type { FinalStatus } from '../status.ts'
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
  /** 执行时打过警告（`log.warn`）：通过了也要让人看到上面有警告 */
  hasWarnings?: boolean
  result: Result
}

/** 这一条本身出错了：模块加载失败、抛了异常、返回值不对。只在一次可以执行几条时出现，其他的照常给出结果 */
export interface Failed extends Base {
  status: 'error'
  error: CliError
}

export type Outcome = Failed | Finished

/** 给人看的状态：比 `status` 多一种「通过但有警告」。`--json` 和退出码不分这一种，仍然算通过 */
export function finalStatusOf(outcome: Outcome): FinalStatus {
  return outcome.status === 'ok' && outcome.hasWarnings === true ? 'warning' : outcome.status
}
