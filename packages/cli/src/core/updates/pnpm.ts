/**
 * 问 pnpm 的两件事：最新发布的是哪个版本，正在运行的 ruleo 是不是它全局安装的。
 * 不自己请求 registry：私有源、按 scope 配的源、token 和代理都在 .npmrc 里，pnpm 读得到。
 */

import { valid } from 'semver'
import { homedir } from 'node:os'
import { promisify } from 'node:util'
import { realpathSync } from 'node:fs'
import { execFile } from 'node:child_process'

import type { Io } from '../io.ts'

import { spawnTarget } from '../../spawn.ts'
import { cliError, errorMessage } from '../errors.ts'

/** 网络不通时 pnpm 会反复重试，不陪它等（毫秒） */
const TIME_LIMIT = 30_000

async function pnpm(parameters: string[], cwd: string, io: Io): Promise<string> {
  const target = spawnTarget('pnpm', parameters, {
    platform: process.platform,
    environment: io.env,
  })
  const { stdout } = await promisify(execFile)(target.command, target.parameters, {
    cwd,
    env: io.env,
    timeout: TIME_LIMIT,
    signal: io.signal,
    windowsHide: true,
    windowsVerbatimArguments: target.windowsVerbatimArguments,
  })
  return stdout
}

/** `cwd`：ruleo 装在哪，从那里找 .npmrc，和装它的时候用同一个源 */
export async function queryLatest(name: string, cwd: string, io: Io): Promise<string> {
  try {
    const output = await pnpm(['view', name, 'dist-tags.latest'], cwd, io)
    const version = valid(output.trim())
    if (version === null) throw new Error(`返回的不是版本号：${output}`)
    return version
  } catch (error) {
    throw cliError(
      'UPDATE_QUERY_FAILED',
      `运行 pnpm view ${name} 看看网络和 .npmrc 里的源对不对：查不到最新版本。\n${errorMessage(error).trim()}`,
      { cause: error },
    )
  }
}

/**
 * `directory`（正在运行的 ruleo 的真实路径）是不是 pnpm 全局安装的那一份。
 * 全局目录的布局随 pnpm 的版本变，所以按它给出的位置比，不自己拼路径（pnpm 10、11、12 实测都给得出）。
 * 问不出来也算不是：宁可让使用者自己更新，也不要另装一份再说更新好了。
 * 从家目录起，和 self-update 运行 `pnpm add --global` 时是同一个 pnpm
 */
export async function isPnpmGlobal(name: string, directory: string, io: Io): Promise<boolean> {
  try {
    const output = await pnpm(['ls', '--global', '--json', '--depth', '0', name], homedir(), io)
    // 形状和想的不一样时会抛错，和问不出来一样处理
    const projects = JSON.parse(output) as { dependencies?: Record<string, { path: string }> }[]
    return projects.some(({ dependencies }) => {
      const location = dependencies?.[name]?.path
      return location !== undefined && realpathSync(location) === directory
    })
  } catch {
    return false
  }
}
