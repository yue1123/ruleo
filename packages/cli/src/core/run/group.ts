/** 组命令：单项并发执行、互不影响。一项出错只记在它自己头上，其他单项照常给出结果 */

import { availableParallelism } from 'node:os'

import type { Failed, Outcome } from './outcome.ts'
import type { Runnable } from '../registry/create.ts'

import { CliError, cliError, errorMessage } from '../errors.ts'

/** 同时最多跑几项：单项多半是起子进程跑工具，按 CPU 核数来 */
function concurrency(): number {
  return Math.max(1, availableParallelism())
}

/** 结果按 items 的顺序给出，和谁先跑完无关 */
export async function runGroup<Item extends Runnable>(
  items: Item[],
  runItem: (item: Item) => Promise<Outcome>,
  limit = concurrency(),
): Promise<Outcome[]> {
  const outcomes = new Map<Item, Outcome>()
  const queue = [...items]
  const worker = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      const start = performance.now()
      try {
        // 有意一个一个等：每个 worker 同时只跑一项，并发数由 worker 的个数决定

        outcomes.set(item, await runItem(item))
      } catch (error) {
        outcomes.set(item, failed(item, error, performance.now() - start))
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return items.flatMap((item) => outcomes.get(item) ?? [])
}

function failed({ name, plugin }: Runnable, error: unknown, durationMs: number): Failed {
  const cause =
    error instanceof CliError
      ? error
      : cliError('INTERNAL', `ruleo 在执行 ${name} 时出错了：${errorMessage(error)}`, {
          cause: error,
        })
  return { name, plugin, status: 'error', durationMs, error: cause }
}
