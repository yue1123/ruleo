/** `pnpm ruleo ai pull` */

import type { pullArguments } from './index.ts'

import { withLock } from './lock.ts'
import { synchronize } from './synchronize.ts'
import { pullInBackground } from './background.ts'
import { defineRun, UsageError } from '../../index.ts'

export const run = defineRun<typeof pullArguments>((context) => {
  const { args } = context
  const isDryRun = args['dry-run'] === true
  if (args.background === true) {
    if (isDryRun || args.force === true) {
      throw new UsageError(
        '去掉 --background，或去掉 --dry-run、--force：--background 是自动同步用的，不输出、也不覆盖你改过的。',
        { code: 'AI_BACKGROUND_CONFLICT' },
      )
    }
    return pullInBackground(context, args.scope)
  }
  const pull = () =>
    synchronize(context, {
      action: 'pull',
      scope: args.scope,
      isForced: args.force === true,
      isDryRun,
    })
  // --dry-run 不写工具的文件，但也要拉取、换掉克隆里的文件：别的正在读它时不能动，所以一样要拿锁
  return withLock(context, pull)
})
