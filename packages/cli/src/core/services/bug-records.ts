/**
 * `~/.ruleo/bugs/` 的读写，只在出错、`ruleo bug` 时动态加载（services/bugs.ts、main.ts）。
 * `~/.ruleo/bugs/`：多半是 ruleo 自己的问题的报错（见 errors.ts 的 reportTarget），一条一个 JSON 文件，只留最近 10 条。
 * `ruleo bug` 读它们整理成 issue。写之前脱敏：家目录换成 `~`、网址里的用户名和密码去掉、格式明确的密钥换掉。
 *
 * 全是同步的读写：没被接住的异常由 bin.ts 在进程事件里报告，报完马上退出，等不到异步的写入。
 * 只在出错时走到这里，文件又小，同步不拖慢什么。记不下来（家目录只读、磁盘满了）就算了，不影响报错和退出码。
 */

import path from 'node:path'
import { homedir } from 'node:os'
import {
  rmSync,
  mkdirSync,
  renameSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'

import type { BugRecord } from '../../api/context.ts'

import { isRecord } from '../../api/guards.ts'
import { redactSecrets } from '../../api/secrets.ts'
import { compareStrings } from '../../api/compare.ts'

/** 留几条：够找到最近出的那次，又不会越攒越多 */
const KEPT_BUGS = 10

export type NewBug = Omit<BugRecord, 'id' | 'time'>

export function bugsDirectory(): string {
  return path.join(homedir(), '.ruleo', 'bugs')
}

/** 记一条，删掉最近 10 条以外的；返回文件路径，记不下来时是 undefined */
export function recordBug(bug: NewBug, now = new Date()): string | undefined {
  try {
    const directory = bugsDirectory()
    mkdirSync(directory, { recursive: true })
    // 同一毫秒里记两条（几条子命令同时出错）也不会撞上
    const id = `${now.toISOString().replaceAll(':', '-')}-${crypto.randomUUID().slice(0, 8)}`
    const record: BugRecord = redactRecord({ id, time: now.toISOString(), ...bug })
    const file = path.join(directory, `${id}.json`)
    // 先写到旁边再改名：ruleo bug 不会读到写了一半的文件
    const temporary = `${file}.${crypto.randomUUID()}.tmp`
    try {
      writeFileSync(temporary, `${JSON.stringify(record, undefined, 2)}\n`)
      renameSync(temporary, file)
    } catch (error) {
      rmSync(temporary, { force: true })
      throw error
    }
    prune(directory)
    return file
  } catch {
    return undefined
  }
}

/** 新的在前；读不出来的文件跳过 */
export function readBugs(): BugRecord[] {
  let names: string[]
  try {
    names = readdirSync(bugsDirectory())
  } catch {
    return []
  }
  return recordFiles(names).flatMap((name) => {
    const value = readJson(path.join(bugsDirectory(), name))
    return isBugRecord(value) ? [value] : []
  })
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/** 记录的文件名，新的在前（文件名以时间开头） */
function recordFiles(names: string[]): string[] {
  return names.filter((name) => name.endsWith('.json')).toSorted((a, b) => compareStrings(b, a))
}

function prune(directory: string): void {
  const old = recordFiles(readdirSync(directory)).slice(KEPT_BUGS)
  for (const name of old) rmSync(path.join(directory, name), { force: true })
}

function isBugRecord(value: unknown): value is BugRecord {
  if (!isRecord(value)) return false
  const strings = ['id', 'time', 'version', 'node', 'os', 'code', 'kind', 'message', 'stack']
  return (
    strings.every((field) => typeof value[field] === 'string') &&
    Array.isArray(value.argv) &&
    value.argv.every((item) => typeof item === 'string')
  )
}

/** 每个字符串都脱敏，结构不变 */
export function redactRecord<Value>(value: Value): Value {
  return redactWith(value, redactor())
}

function redactWith<Value>(value: Value, redactText: (text: string) => string): Value {
  if (typeof value === 'string') return redactText(value) as Value
  if (Array.isArray(value)) {
    return value.map((item: unknown) => redactWith(item, redactText)) as Value
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redactWith(item, redactText)]),
    ) as Value
  }
  return value
}

export function redact(text: string): string {
  return redactor()(text)
}

/**
 * 记录会贴进公开的 issue：
 * - 格式明确的密钥换成种类（和 `ruleo ai push` 推回之前找的是同一份规则）
 * - 网址里的用户名和密码去掉（`https://user:token@host`、`https://token@host`）
 * - 家目录换成 `~`：路径里常有用户名。家目录是符号链接时，解析过的真实路径（堆栈、realpath 过的项目路径）也换
 *
 * 家目录的匹配只算一次，一条记录里的每个字符串共用
 */
function redactor(): (text: string) => string {
  const home = homedir()
  // 家目录是 / 或空的（容器里）时换了反而把路径弄乱
  const homes = home.length > 1 ? [home, realPath(home)] : []
  const prefixes = new Set(homes.flatMap((each) => [each, each.replaceAll('\\', '/')]))
  // 后面要是路径的分隔或者到头了：/Users/dh 不能把 /Users/dhx 换掉一半
  const patterns = Array.from(
    prefixes,
    (prefix) => new RegExp(`${escapeRegExp(prefix)}(?=[\\\\/\\s"'\`:)]|$)`, 'gmu'),
  )
  return (text) => {
    // 先去掉网址里的：用户名的位置上是 token 时，整段去掉比换成种类干净
    let redacted = redactSecrets(text.replaceAll(/\b([a-z][a-z\d+.-]*:\/\/)[^\s/@'"]+@/giu, '$1'))
    for (const pattern of patterns) redacted = redacted.replace(pattern, '~')
    return redacted
  }
}

function realPath(file: string): string {
  try {
    return realpathSync(file)
  } catch {
    return file
  }
}

/** Node 22 还没有 RegExp.escape */
function escapeRegExp(text: string): string {
  return text.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)
}
