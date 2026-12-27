/**
 * `~/.ruleo/update/`：更新检查记下的东西，这台机器上所有的 ruleo 共用一份。
 *
 *   state.json    前台的命令写：上次检查和提示的时间、看过更新日志的版本
 *   latest.json   检查写：查到的最新版本
 *   template-state.json、template-latest.json   项目模板的，分工一样（template-state.ts）
 *
 * 分成两个文件，是因为后台的检查和前台的命令会同时写：写进同一个文件的话，
 * 后写的会用读到的旧内容盖掉对方刚写的，更新日志就会再显示一遍。
 * 丢了、坏了都不要紧（最多多查一次、少显示一次更新日志），所以读不出来当成空的，不报错。
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { rm, mkdir, rename, readFile, writeFile } from 'node:fs/promises'

import { isRecord } from '../../api/guards.ts'

export interface UpdateState {
  /** 上次开始检查的时间（ISO）。检查失败也算：断网时不会每条命令都再查一次 */
  checkedAt?: string
  /** 上次提示有新版本的时间（ISO） */
  notifiedAt?: string
  /** 给使用者看过更新日志的最高版本：运行的版本比它新，说明刚更新过 */
  seen?: string
}

const FIELDS = ['checkedAt', 'notifiedAt', 'seen'] as const

type StateFile = 'latest' | 'state' | 'template-latest' | 'template-state'

export function fileOf(name: StateFile): string {
  return path.join(homedir(), '.ruleo', 'update', `${name}.json`)
}

export async function readState(): Promise<UpdateState> {
  const value = await read(fileOf('state'))
  return Object.fromEntries(
    FIELDS.filter((field) => typeof value[field] === 'string').map((field) => [
      field,
      value[field],
    ]),
  )
}

/** 只改写了的字段 */
export async function updateState(changes: UpdateState): Promise<void> {
  await write(fileOf('state'), { ...(await readState()), ...changes })
}

/** 上次查到的最新版本，没查到过时 undefined */
export async function readLatest(): Promise<string | undefined> {
  const { latest } = await read(fileOf('latest'))
  return typeof latest === 'string' ? latest : undefined
}

export async function recordLatest(latest: string): Promise<void> {
  await write(fileOf('latest'), { latest })
}

/** 没有、坏了都是空的 */
export async function read(file: string): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(await readFile(file, 'utf8'))
    return isRecord(value) ? value : {}
  } catch {
    return {}
  }
}

/**
 * 先写到旁边再改名：直接覆盖时文件有一瞬间是空的，另一个 ruleo 正好读到，
 * 就会当成第一次运行，漏掉更新日志
 */
export async function write(file: string, value: object): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  // 用全局的 crypto：每条命令都会加载这个文件，引入 node:crypto 要多花 2 毫秒
  const temporary = `${file}.${crypto.randomUUID()}`
  try {
    await writeFile(temporary, `${JSON.stringify(value, undefined, 2)}\n`)
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}
