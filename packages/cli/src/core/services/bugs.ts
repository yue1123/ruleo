/**
 * 上下文里的 `bugs`：内核记下的报错、整理 issue 用的环境信息、ruleo 自己的地址。
 * 每条命令都会建这个对象，所以建的时候什么都不做：不读文件，读写记录的模块（bug-records.ts）用到时才加载。
 */

import type { Bugs, Updates, RuleoLinks, InstallKind, BugEnvironment } from '../../api/context.ts'

export function createBugs({
  updates,
  links,
  system,
}: {
  updates: Pick<Updates, 'current'>
  /** 只在调用时读：地址来自包的 package.json */
  links: () => RuleoLinks
  /** Node 的版本和系统，由内核入口给（同一份也记进报错） */
  system: () => Pick<BugEnvironment, 'node' | 'os'>
}): Bugs {
  return {
    records: async () => {
      const { readBugs } = await import('./bug-records.ts')
      return readBugs()
    },
    environment: async () => {
      const current = await updates.current()
      // 去掉包名和版本，剩下的是怎么装的
      const install = Object.fromEntries(
        Object.entries(current).filter(([key]) => key !== 'name' && key !== 'version'),
      ) as InstallKind
      const { redactRecord } = await import('./bug-records.ts')
      return redactRecord({ version: current.version, ...system(), install })
    },
    links: () => Promise.resolve(links()),
  }
}
