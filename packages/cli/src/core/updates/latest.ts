/**
 * 查最新发布的版本：按 install.ts 给出的命令依次问，前一个没装就问下一个（默认 pnpm，没有时 npm）。
 * 不自己请求 registry：私有源、按 scope 配的源、token 和代理都在 .npmrc 里，包管理器读得到。
 */

import { valid } from 'semver'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'

import type { Io } from '../io.ts'
import type { LatestQuery } from './install.ts'

import { spawnTarget } from '../../spawn.ts'
import { cliError, errorMessage } from '../errors.ts'
import { unreachableHint } from '../../api/network.ts'

/** 网络不通时包管理器会反复重试，不陪它等（毫秒） */
const TIME_LIMIT = 30_000

async function output(
  query: LatestQuery,
  cwd: string,
  { io, timeLimit }: { io: Io; timeLimit: number },
): Promise<string> {
  const target = spawnTarget(query.command, query.parameters, {
    platform: process.platform,
    environment: io.env,
  })
  const { stdout } = await promisify(execFile)(target.command, target.parameters, {
    cwd,
    env: io.env,
    timeout: timeLimit,
    signal: io.signal,
    windowsHide: true,
    windowsVerbatimArguments: target.windowsVerbatimArguments,
  })
  return stdout
}

/** 命令不存在：换下一个问。别的错（断网、源不对）换了也一样，直接报 */
function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

/** 等到 timeout 被结束的（被中断的不算：那是使用者自己停的） */
function isTimedOut(error: unknown, io: Io): boolean {
  return !io.signal.aborted && (error as { killed?: unknown } | undefined)?.killed === true
}

/**
 * `cwd`：ruleo 装在哪，从那里找 .npmrc，和装它的时候用同一个源。
 * `timeLimit` 只给测试用：不用真的等 30 秒
 */
export async function queryLatest(
  queries: LatestQuery[],
  cwd: string,
  io: Io,
  timeLimit = TIME_LIMIT,
): Promise<string> {
  let failure: unknown
  let tried = queries[0]
  for (const query of queries) {
    tried = query
    try {
      const stdout = await output(query, cwd, { io, timeLimit })
      const read = query.read(stdout)
      const version = typeof read === 'string' ? valid(read) : undefined
      if (version === undefined || version === null) {
        throw new Error(`返回的不是版本号：${stdout.trim()}`)
      }
      return version
    } catch (error) {
      failure = error
      if (!isMissing(error)) break
    }
  }
  const line = tried === undefined ? '' : [tried.command, ...tried.parameters].join(' ')
  // execFile 的报错里有整条命令和包管理器的 stderr
  const detail = errorMessage(failure).trim()
  // 连不上时检查源也没用：先让使用者把网络、VPN 连上
  const hint = unreachableHint(detail, {
    isTimedOut: isTimedOut(failure, io),
    target: '包的源（.npmrc 里的 registry）',
  })
  const message =
    hint === undefined
      ? `运行 ${line} 看看网络和源对不对：查不到最新版本。\n${detail}`
      : `${hint}\n查不到最新版本，问的是 ${line}。\n${detail}`
  throw cliError('UPDATE_QUERY_FAILED', message, { cause: failure })
}
