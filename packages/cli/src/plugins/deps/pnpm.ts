/** 起 pnpm：查有没有新版本和新版本的要求，安装 */

import type { ChildProcess } from 'node:child_process'

import { once } from 'node:events'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'

import type { Context } from '../../index.ts'
import type { Requirements } from './manifest.ts'

import { dependencyError } from './errors.ts'
import { isRecord, unreachableHint } from '../../index.ts'
import { stringEntries, requirementsOf } from './manifest.ts'

export type PnpmContext = Pick<Context, 'env' | 'root' | 'signal'>

/**
 * 每次查几个、同时起几个 pnpm。pnpm 查的过程中不输出进度，分批才知道查到哪了。
 * 本仓库 99 个依赖实测：有缓存时和一次查完一样快（0.8 秒），没有缓存时 2.6 秒，一次查完 2.0 秒
 */
const BATCH_SIZE = 10
const CONCURRENCY = 4
/** npm 的包名。Windows 上参数要经 shell，别的字符不放进去；它们也不会是 registry 上的包 */
const PACKAGE_NAME = /^(?:@[\w.~-]+\/)?[\w.~-]+$/u

interface Finished {
  isOk: boolean
  stdout: string
  /** 失败时给人看的原文 */
  detail: string
}

async function pnpm(parameters: string[], { env, root, signal }: PnpmContext): Promise<Finished> {
  const running = promisify(execFile)('pnpm', parameters, {
    cwd: root,
    env,
    signal,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // Windows 上 pnpm 是 .cmd，要经 shell 才起得来
    shell: process.platform === 'win32',
  })
  try {
    const { stdout } = await running
    return { isOk: true, stdout, detail: '' }
  } catch (error) {
    if (signal.aborted) {
      // 被中断时 execFile 不等子进程退出就报错：等它真的停了再往外抛，不然它还会接着写刚还原的文件
      await stopped(running.child)
      throw signal.reason
    }
    const {
      code,
      message,
      stdout = '',
      stderr = '',
    } = error as NodeJS.ErrnoException & {
      stdout?: string
      stderr?: string
    }
    if (code === 'ENOENT') {
      throw dependencyError('QUERY_FAILED', '先安装 pnpm：ruleo deps 用它查版本和安装。', error)
    }
    return { isOk: false, stdout, detail: `${stdout}${stderr}`.trim() || message }
  }
}

/**
 * 等多久还不退出就强制结束（毫秒）。被中断后内核最多等 1 秒（docs/cli/plugin-api.md 的「插件可以依赖的行为」），
 * 要留出还原文件的时间
 */
const STOP_TIMEOUT = 500

/** 等已经收到结束信号的子进程退出 */
async function stopped(child: ChildProcess): Promise<void> {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return
  const timer = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT)
  await once(child, 'exit')
  clearTimeout(timer)
}

export interface Release {
  latest: string
  /** 这个 pnpm 没给出新版本的 package.json 时没有 */
  requirements?: Requirements
}

/**
 * 有新版本的依赖：名字 → 最新版本和它的要求。遵守 minimumReleaseAge 和 ignoreDependencies，由 pnpm 判断。
 * `--long` 才会带上新版本的 package.json（latestManifest）：pnpm 查版本时已经拿到了，不用再逐个查
 */
async function queryBatch(
  names: readonly string[],
  context: PnpmContext,
  isWorkspace: boolean,
): Promise<Map<string, Release>> {
  const scope = isWorkspace ? ['-r'] : []
  // 有过期的依赖时退出码也是 1：看输出是不是 JSON，不看退出码
  const { stdout, detail } = await pnpm(
    ['outdated', ...scope, '--long', '--format', 'json', ...names],
    context,
  )
  const found = parseOutput(stdout)
  if (found === undefined) {
    if (detail.includes('OUTDATED_NO_LOCKFILE')) {
      throw dependencyError(
        'QUERY_FAILED',
        '先运行 pnpm install：没有 lockfile，查不出装的是哪个版本。',
      )
    }
    const lead = unreachableHint(detail) ?? '按 pnpm 的报错处理后重试：pnpm outdated 失败了。'
    throw dependencyError('QUERY_FAILED', `${lead}\n${detail}`)
  }
  const releases = new Map<string, Release>()
  for (const [name, value] of Object.entries(found)) {
    if (!isRecord(value) || typeof value.latest !== 'string') continue
    const { latest, latestManifest } = value
    releases.set(name, {
      latest,
      ...(isRecord(latestManifest) && { requirements: requirementsOf(latestManifest, latest) }),
    })
  }
  return releases
}

/** 查 `names` 里哪些有新版本，每查完一批调用一次 `report`。有一批失败就停下，报它的错 */
export async function queryOutdated(
  names: readonly string[],
  context: PnpmContext,
  { isWorkspace, report }: { isWorkspace: boolean; report: (done: number, total: number) => void },
): Promise<Map<string, Release>> {
  const valid = names.filter((name) => PACKAGE_NAME.test(name))
  const queue = Array.from({ length: Math.ceil(valid.length / BATCH_SIZE) }, (_, index) =>
    valid.slice(index * BATCH_SIZE, (index + 1) * BATCH_SIZE),
  )
  const failed = new AbortController()
  const signal = AbortSignal.any([context.signal, failed.signal])
  const releases = new Map<string, Release>()
  let done = 0
  const work = async (): Promise<void> => {
    for (let batch = queue.shift(); batch !== undefined; batch = queue.shift()) {
      const found = await queryBatch(batch, { ...context, signal }, isWorkspace)
      for (const [name, release] of found) releases.set(name, release)
      done += batch.length
      report(done, valid.length)
    }
  }
  report(done, valid.length)
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      try {
        await work()
      } catch (error) {
        // 停下别的几批，等它们都结束了再报错；只有第一个原因留得下来
        queue.length = 0
        failed.abort(error)
      }
    }),
  )
  if (failed.signal.aborted) throw failed.signal.reason
  return releases
}

/** registry 上的全部版本，和各自的发布时间（有的私有源不给） */
export interface Published {
  versions: string[]
  time: Record<string, string>
}

/** 查不到时 undefined */
export async function queryVersions(
  name: string,
  context: PnpmContext,
): Promise<Published | undefined> {
  const found = await view([name, 'versions', 'time'], context)
  if (found === undefined) return undefined
  const { versions, time } = found
  // 只有一个版本时不是数组
  const list = Array.isArray(versions) ? versions : [versions]
  return {
    versions: list.filter((version) => typeof version === 'string'),
    time: stringEntries(time),
  }
}

/** 一个版本的要求；查不到时 undefined */
export async function queryVersion(
  name: string,
  version: string,
  context: PnpmContext,
): Promise<{ requirements: Requirements; isDeprecated: boolean } | undefined> {
  const fields = ['version', 'peerDependencies', 'engines', 'deprecated']
  const found = await view([`${name}@${version}`, ...fields], context)
  if (found === undefined) return undefined
  return {
    requirements: requirementsOf(found, version),
    isDeprecated: typeof found.deprecated === 'string' && found.deprecated !== '',
  }
}

async function view(
  parameters: string[],
  context: PnpmContext,
): Promise<Record<string, unknown> | undefined> {
  const { isOk, stdout } = await pnpm(['view', ...parameters, '--json'], context)
  return isOk ? parseOutput(stdout) : undefined
}

/** 发布多久以后才能装（分钟），和不受它限制的包。`pnpm view` 不管这个设置，要自己筛 */
export interface ReleaseAge {
  minutes: number
  excluded: string[]
}

export async function readReleaseAge(context: PnpmContext): Promise<ReleaseAge> {
  const [minutes, excluded] = await Promise.all(
    ['minimumReleaseAge', 'minimumReleaseAgeExclude'].map(async (key) => {
      const { isOk, stdout } = await pnpm(['config', 'get', key, '--json'], context)
      return isOk ? parseJson(stdout) : undefined
    }),
  )
  return {
    minutes: Number(minutes) || 0,
    excluded: Array.isArray(excluded) ? excluded.filter((item) => typeof item === 'string') : [],
  }
}

/** 安装，更新 lockfile。失败时返回原文；CI 里 pnpm 默认不许改 lockfile，这里要改 */
export async function install(context: PnpmContext): Promise<string | undefined> {
  const { isOk, detail } = await pnpm(['install', '--no-frozen-lockfile'], context)
  return isOk ? undefined : detail
}

/**
 * pnpm 的警告也打在 stdout（如某个包的 engines 和当前的 Node 不符），在 JSON 前面，跳过它们。
 * 有报错时不跳过：连不上源时 pnpm 会用旧的缓存照样给出 JSON，不能当成查到了
 */
function parseOutput(stdout: string): Record<string, unknown> | undefined {
  const start = stdout.search(/^\{/mu)
  if (start === -1 || stdout.slice(0, start).includes('ERR_PNPM')) return undefined
  return parseRecord(stdout.slice(start))
}

function parseRecord(text: string): Record<string, unknown> | undefined {
  const value = parseJson(text)
  return isRecord(value) ? value : undefined
}

/** 没设的设置是空的输出 */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
