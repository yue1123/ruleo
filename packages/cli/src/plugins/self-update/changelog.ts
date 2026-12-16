/** `ruleo changelog`：日志随包发布，不联网 */

import { valid } from 'semver'

import type { changelogArguments } from './index.ts'

import { defineRun, UsageError } from '../../index.ts'

export const run = defineRun<typeof changelogArguments>(async ({ args, mode, updates }) => {
  const { since } = args
  if (since !== undefined && valid(since) === null) {
    throw new UsageError(`--since 写一个完整的版本号，如 1.2.0：「${since}」不是。`, {
      code: 'CHANGELOG_INVALID_VERSION',
    })
  }
  const { version } = await updates.current()
  const notes = await updates.changelog(since)
  // agent 看过不算使用者看过。没有日志也要记：不然 self-update 说过更新了，下一条命令还会再说一遍
  if (since !== undefined && mode.interactive) await updates.markSeen(since)
  const missing =
    since === undefined
      ? `${version} 没有带更新日志。`
      : `${since} 到 ${version} 之间没有更新日志。`
  return {
    ok: true,
    data: { version, notes },
    text: notes.length === 0 ? missing : notes.map(({ text }) => text).join('\n\n'),
  }
})
