/**
 * 把确定的改法（「建议加入」「配置可疑」对 turbo.json 的改动）做成 git diff 格式的补丁，可以直接交给 `git apply`。
 *
 * - 只改要改的那几处：在原文上编辑（用 jsonc-parser 找位置），缩进、键的顺序和注释都不动
 * - diff 由 git 生成（`git diff --no-index`），文件头换成 a/ b/ 路径，`git apply` 默认就能应用。
 *   路径相对 git 仓库的根目录：turbo 的根目录可能只是它的一个子目录，写成别的 `git apply` 会跳过而不报错
 * - 不往仓库里写任何文件：改后的内容放在临时目录里比较
 *
 * 「需要人判断」的脚本没有确定的答案，不进补丁；判断写进 package.json 之后再运行一次，对应的改法才会出现。
 */

import type { Node } from 'jsonc-parser'

import path from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { rm, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { parseTree, stripComments, findNodeAtLocation } from 'jsonc-parser'

import type { Fix, DiscoverResult } from './types.ts'

import { DiscoverError } from './settings.ts'

const execute = promisify(execFile)

/** 没有确定的改法时是空字符串 */
export async function createPatch(result: DiscoverResult, signal?: AbortSignal): Promise<string> {
  // 同一个文件可能有两条改法（配置可疑的、建议加入的），合到一起改
  const byFile = new Map<string, Fix[]>()
  for (const fix of result.fixes) {
    if (fix.kind !== 'turbo-json') continue
    byFile.set(fix.file, [...(byFile.get(fix.file) ?? []), fix])
  }
  if (byFile.size === 0) return ''

  const prefix = await gitPrefix(result.root, signal)
  const directory = await mkdtemp(path.join(tmpdir(), 'repo-turbo-discover-'))
  try {
    const patches: string[] = []
    for (const [file, fixes] of byFile) {
      const tasks = Object.assign({}, ...fixes.map((fix) => fix.entries)) as Tasks
      const isNew = fixes.some((fix) => fix.create)
      const before = isNew ? undefined : await readFile(path.join(result.root, file), 'utf8')
      const after = before === undefined ? newConfig(tasks) : editConfig(before, tasks)
      if (after === before) continue
      // 一个文件一个文件来：临时目录里每次只放这一对文件

      patches.push(await diff({ directory, file: `${prefix}${file}`, before, after, signal }))
    }
    return patches.join('')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** 任务名 → 要写进去的字段 */
type Tasks = Record<string, Record<string, unknown>>

/** 原文用的缩进和换行符，新加的内容沿用 */
interface Formatting {
  /** 一级缩进 */
  unit: string
  eol: string
}

/** 包级 turbo.json 还不存在：新建，必须带 `extends` */
function newConfig(tasks: Tasks): string {
  const formatting = { unit: '  ', eol: '\n' }
  return `${serialize({ extends: ['//'], tasks }, '', formatting)}\n`
}

/**
 * 在原文上改：已有的任务只改给出的字段，没有的任务整个加上。
 * 用 jsonc-parser 只是为了找到位置，文字自己拼：它自带的格式化会把改动处前后的内容一起重排
 * （写在一行里的数组被展开），diff 里就多出无关的改动。
 */
function editConfig(source: string, tasks: Tasks): string {
  const formatting = detectFormatting(source)
  let text = source
  for (const [task, fields] of Object.entries(tasks)) {
    if (find(text, ['tasks']) === undefined) {
      text = setProperty(text, { at: [], key: 'tasks', value: { [task]: fields } }, formatting)
    } else if (find(text, ['tasks', task]) === undefined) {
      text = setProperty(text, { at: ['tasks'], key: task, value: fields }, formatting)
    } else {
      for (const [key, value] of Object.entries(fields)) {
        text = setProperty(text, { at: ['tasks', task], key, value }, formatting)
      }
    }
  }
  return text
}

function find(text: string, location: string[]): Node | undefined {
  const tree = parseTree(text)
  return tree === undefined ? undefined : findNodeAtLocation(tree, location)
}

/** 给 `at` 处的对象设一个属性：已有就换掉它的值（数组是补上缺的项），没有就加在最后 */
function setProperty(
  text: string,
  { at, key, value }: { at: string[]; key: string; value: unknown },
  formatting: Formatting,
): string {
  const object = find(text, at)
  // 不是对象（turbo 自己会先报错）：不动它
  if (object?.type !== 'object') return text
  const properties = object.children ?? []
  const existing = properties.find((property) => property.children?.[0]?.value === key)
  const current = existing?.children?.[1]
  if (existing !== undefined && current !== undefined) {
    if (current.type === 'array' && Array.isArray(value)) {
      return addItems(text, current, value, formatting)
    }
    const written = serialize(value, lineIndent(text, existing.offset), formatting)
    return splice(text, current.offset, current.length, written)
  }

  const name = JSON.stringify(key)
  if (properties.length > 0) {
    return append(text, object, formatting, (indent) =>
      indent === undefined
        ? `${name}: ${inline(value)}`
        : `${name}: ${serialize(value, indent, formatting)}`,
    )
  }
  // 空对象：展开成多行。里面可能只有注释，留着，新的属性写在它后面
  const outer = lineIndent(text, object.offset)
  const inner = `${outer}${formatting.unit}`
  const kept = text.slice(object.offset, object.offset + object.length - 1).trimEnd()
  const property = `${name}: ${serialize(value, inner, formatting)}`
  const expanded = `${kept}${formatting.eol}${inner}${property}${formatting.eol}${outer}}`
  return splice(text, object.offset, object.length, expanded)
}

/** 数组里只加原来没有的项，已有的项和中间的注释不动 */
function addItems(text: string, array: Node, value: unknown[], formatting: Formatting): string {
  const items = array.children ?? []
  const written = new Set<unknown>(items.map((item) => item.value as unknown))
  // ../ 开头的是 turbo 展开 $TURBO_ROOT$ 以后的样子，原文里已经有了
  const added = value.filter((item) => !written.has(item) && !String(item).startsWith('../'))
  if (added.length === 0) return text
  if (items.length > 0) {
    return append(text, array, formatting, (indent) =>
      added
        .map((item) => JSON.stringify(item))
        .join(indent === undefined ? ', ' : `,${formatting.eol}${indent}`),
    )
  }
  const content = text.slice(array.offset + 1, array.offset + array.length - 1)
  if (content.trim() === '') return splice(text, array.offset, array.length, inline(added))
  // 只有注释：留着，新的项写在它后面
  const outer = lineIndent(text, array.offset)
  const lines = added.map((item) => `${outer}${formatting.unit}${JSON.stringify(item)}`)
  const separator = `,${formatting.eol}`
  return splice(
    text,
    array.offset,
    array.length,
    `[${content.trimEnd()}${formatting.eol}${lines.join(separator)}${formatting.eol}${outer}]`,
  )
}

/**
 * 在对象或数组（不能是空的）的最后一项后面接着写。最后一项后面同一行的注释说的是它，留在它那一行；原来有结尾逗号的，新加的也有。
 * `write` 写出新的内容：`indent` 是它所在行的缩进，整个对象写在一行里时是 undefined。
 */
function append(
  text: string,
  container: Node,
  formatting: Formatting,
  write: (indent: string | undefined) => string,
): string {
  const last = container.children?.at(-1)
  if (last === undefined) return text
  const afterLast = last.offset + last.length
  const end = container.offset + container.length
  const tail = readTail(text.slice(afterLast, end))
  const isInline = !text.slice(container.offset, end).includes('\n')
  const indent = isInline ? undefined : lineIndent(text, last.offset)
  const item = `${indent === undefined ? ' ' : `${formatting.eol}${indent}`}${write(indent)}`
  const kept = text.slice(afterLast, afterLast + tail.length)
  const addition = tail.hasComma ? `${kept}${item},` : `,${kept}${item}`
  return splice(text, afterLast, tail.length, addition)
}

/** 最后一项后面的文字里，属于它的有多长（结尾逗号和同一行的注释），有没有结尾逗号 */
function readTail(text: string): { length: number; hasComma: boolean } {
  // 注释换成等长的空格再找逗号：注释里也可能有逗号
  const comma = stripComments(text, ' ').indexOf(',')
  const start = comma + 1
  const comments =
    /^(?:[\t ]*(?:\/\/[^\r\n]*|\/\*[\s\S]*?\*\/))*/u.exec(text.slice(start))?.[0] ?? ''
  return { length: start + comments.length, hasComma: comma !== -1 }
}

function splice(text: string, offset: number, length: number, content: string): string {
  return `${text.slice(0, offset)}${content}${text.slice(offset + length)}`
}

/** `offset` 所在那一行开头的空白 */
function lineIndent(text: string, offset: number): string {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1
  return /^[\t ]*/u.exec(text.slice(lineStart, offset))?.[0] ?? ''
}

/** 和 Prettier 排出来的一样：对象每个属性一行，数组写在一行里。`indent` 是这个值所在行的缩进 */
function serialize(value: unknown, indent: string, formatting: Formatting): string {
  if (Array.isArray(value) || !isRecord(value)) return inline(value)
  const entries = Object.entries(value)
  if (entries.length === 0) return '{}'
  const inner = `${indent}${formatting.unit}`
  const lines = entries.map(
    ([key, item]) => `${inner}${JSON.stringify(key)}: ${serialize(item, inner, formatting)}`,
  )
  return `{${formatting.eol}${lines.join(`,${formatting.eol}`)}${formatting.eol}${indent}}`
}

/** 写在一行里 */
function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => inline(item)).join(', ')}]`
  if (!isRecord(value)) return JSON.stringify(value)
  const entries = Object.entries(value)
  if (entries.length === 0) return '{}'
  return `{ ${entries.map(([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`).join(', ')} }`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 沿用原文的缩进和换行符；看不出来时按 2 个空格 */
function detectFormatting(source: string): Formatting {
  const root = parseTree(source)
  const first = root?.children?.[0]
  const content = root === undefined ? source : source.slice(root.offset)
  // 先看第一个属性：文件开头、属性前面可能有块注释，里面每行开头的空格不是缩进
  const own = first === undefined ? '' : lineIndent(source, first.offset)
  return {
    unit: own === '' ? (/^(?<indent>[\t ]+)\S/mu.exec(content)?.groups?.indent ?? '  ') : own,
    eol: source.includes('\r\n') ? '\r\n' : '\n',
  }
}

/**
 * 仓库根目录在 git 仓库里的位置（`frontend/`）；就是 git 仓库的根目录、或者不在 git 仓库里时是空字符串。
 */
async function gitPrefix(root: string, signal: AbortSignal | undefined): Promise<string> {
  try {
    const { stdout } = await execute('git', ['rev-parse', '--show-prefix'], {
      cwd: root,
      encoding: 'utf8',
      signal,
    })
    return stdout.replace(/\r?\n$/u, '')
  } catch {
    // 没装 git 时后面的 git diff 会报错
    return ''
  }
}

interface DiffInput {
  directory: string
  /** 相对 git 仓库的根目录 */
  file: string
  /** 文件还不存在时是 undefined */
  before: string | undefined
  after: string
  signal: AbortSignal | undefined
}

async function diff({ directory, file, before, after, signal }: DiffInput): Promise<string> {
  const beforeFile = path.join(directory, 'before')
  const afterFile = path.join(directory, 'after')
  if (before !== undefined) await writeFile(beforeFile, before)
  await writeFile(afterFile, after)
  const output = await gitDiff(
    directory,
    before === undefined ? '/dev/null' : beforeFile,
    afterFile,
    signal,
  )
  // 只要 @@ 开始的改动部分：文件头里是临时文件的名字，换成仓库里的路径
  const hunks = output.slice(Math.max(0, output.search(/^@@ /mu)))
  const header =
    before === undefined
      ? `diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n`
      : `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n`
  return `${header}${hunks}`
}

async function gitDiff(
  cwd: string,
  before: string,
  after: string,
  signal: AbortSignal | undefined,
): Promise<string> {
  const parameters = ['diff', '--no-index', '--no-color', '--no-ext-diff', '--', before, after]
  try {
    const { stdout } = await execute('git', parameters, { cwd, encoding: 'utf8', signal })
    return stdout
  } catch (error) {
    const failure = error as { code?: number | string; message: string; stdout?: string }
    // 有差异时 git 以 1 退出，这正是我们要的
    if (failure.code === 1 && failure.stdout !== undefined) return failure.stdout
    throw new DiscoverError(
      `先安装 git 再用 --patch：补丁由 git diff 生成，运行 git 失败了（${failure.message}）。`,
      { cause: error, code: 'TURBO_DISCOVER_GIT' },
    )
  }
}
