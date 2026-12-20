/**
 * `~/.ruleo/run/last.json`：每个仓库上一次 `ruleo run` 运行的脚本，`pnpm ruleo run -` 照着再运行一次。
 * 放家目录不放项目：不往仓库里写文件，也不用进 .gitignore。
 *
 * 按仓库根目录的绝对路径分，只留最近用过的 MAX_REPOSITORIES 个：临时目录里的仓库删了以后，记录不会一直堆下去。
 * 丢了、坏了都不要紧（最多提示一次「还没运行过」），读不出来当成空的，写不进去也不挡着运行脚本。
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { rm, mkdir, rename, readFile, writeFile } from 'node:fs/promises'

import { isRecord } from '../../index.ts'

/** 包记目录（根目录是 .）：改了包名也找得到 */
export interface LastRun {
  dir: string
  script: string
  args: string[]
}

interface Recorded extends LastRun {
  /** 记下的时间（ISO），超过 MAX_REPOSITORIES 时去掉最早的 */
  at: string
}

const MAX_REPOSITORIES = 50

function historyFile(): string {
  return path.join(homedir(), '.ruleo', 'run', 'last.json')
}

export async function readLastRun(root: string): Promise<LastRun | undefined> {
  const all = await readAll()
  return all[root]
}

export async function recordLastRun(root: string, last: LastRun): Promise<void> {
  const all = { ...(await readAll()), [root]: { ...last, at: new Date().toISOString() } }
  const kept = Object.entries(all)
    .toSorted(([, left], [, right]) => right.at.localeCompare(left.at))
    .slice(0, MAX_REPOSITORIES)
  await write(historyFile(), Object.fromEntries(kept))
}

async function readAll(): Promise<Record<string, Recorded>> {
  let value: unknown
  try {
    value = JSON.parse(await readFile(historyFile(), 'utf8'))
  } catch {
    return {}
  }
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, Recorded] => isRecorded(entry[1])),
  )
}

function isRecorded(value: unknown): value is Recorded {
  return (
    isRecord(value) &&
    typeof value.dir === 'string' &&
    typeof value.script === 'string' &&
    typeof value.at === 'string' &&
    Array.isArray(value.args) &&
    value.args.every((each) => typeof each === 'string')
  )
}

/** 先写到旁边再改名：几个终端同时运行时，另一个读到的不会是写了一半的文件 */
async function write(file: string, value: object): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.${crypto.randomUUID()}`
  try {
    // 参数里可能有令牌之类的值：只给自己读写，改名后保留这个权限
    await writeFile(temporary, `${JSON.stringify(value, undefined, 2)}\n`, { mode: 0o600 })
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}
