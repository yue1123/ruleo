/**
 * 上下文里的 `bugs`：内核记下的报错、整理 issue 用的环境信息、ruleo 自己的地址。
 * 每条命令都会建这个对象，所以建的时候什么都不做：不读文件，读写记录的模块（bug-records.ts）用到时才加载。
 */

import type { Bugs, RuleoLinks, BugEnvironment } from '../../api/context.ts'

export function createBugs({
  links,
  environment,
}: {
  /** 只在调用时读：地址来自包的 package.json */
  links: () => RuleoLinks
  /** 还没脱敏的环境信息，由内核入口给（同一份也记进报错） */
  environment: () => BugEnvironment
}): Bugs {
  return {
    records: async () => {
      const { readBugs } = await import('./bug-records.ts')
      return readBugs()
    },
    environment: async () => {
      const { redactRecord } = await import('./bug-records.ts')
      return redactRecord(environment())
    },
    links: () => Promise.resolve(links()),
  }
}
