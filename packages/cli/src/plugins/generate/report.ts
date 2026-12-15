/**
 * 文字输出：生成器列表（每个带一条能直接复制的用法）、生成结果（每个文件一行）。
 * 颜色只在 `mode.color` 时加；没写名字的报错也带上用法，那里不上色。
 */

import { styleText } from 'node:util'

import type { PlannedFile } from './plan.ts'
import type { Generator, FileStatus } from './types.ts'

type Paint = (text: string) => string

interface Style {
  title: Paint
  muted: Paint
  good: Paint
}

export function createStyle(isColored: boolean): Style {
  const paint =
    (format: Parameters<typeof styleText>[0]): Paint =>
    (text) =>
      // 要不要上色内核已经判断过，不让 Node 再去看 process.stdout
      isColored ? styleText(format, text, { validateStream: false }) : text
  return { title: paint('bold'), muted: paint('dim'), good: paint('green') }
}

export const PLAIN: Style = createStyle(false)

const CHECK_HINT = '接着运行 pnpm ruleo check --changed，检查生成的文件。'

export function formatList(generators: readonly Generator[], source: string, style: Style): string {
  const blocks = generators.map((generator) => formatUsage(generator, style).join('\n'))
  return [
    '',
    `  ${style.muted('生成器来自')} ${source}`,
    '',
    blocks.join('\n\n'),
    '',
    `  ${style.muted('写到目标包的生成器默认用当前目录所在的包，--package <包名或目录> 换一个。')}`,
  ].join('\n')
}

/** 一个生成器的用法：名字（和项目加的规则）、一条能直接运行的命令、写到哪里、选项 */
export function formatUsage(generator: Generator, style: Style): string[] {
  const { name, options } = generator
  const label = (text: string): string => `    ${style.muted(text)}  `
  const lines = [
    `  ${style.title(generator.generator)}  ${generator.description}`,
    `${label('用法')}${exampleCommand(generator)}`,
    `${label('名字')}${name.description}`,
    ...(name.project === undefined
      ? []
      : [`${label('项目')}${name.project.description}（ruleo.config.ts）`]),
    `${label('写到')}${target(generator)}`,
  ]
  const entries = Object.entries(options).map(([key, option]) => {
    const value = option.choices === undefined ? '<值>' : option.choices.join('|')
    const note =
      option.required === true ? '必填' : `默认${option.default ? ` ${option.default}` : '空'}`
    return [`--set ${key}=${value}`, `${option.description}（${note}）`] as const
  })
  const width = Math.max(0, ...entries.map(([flag]) => displayWidth(flag)))
  for (const [index, [flag, description]] of entries.entries()) {
    const prefix = index === 0 ? label('选项') : ' '.repeat(10)
    lines.push(`${prefix}${flag}${' '.repeat(width - displayWidth(flag))}  ${description}`)
  }
  return lines
}

/** 照着 example 写、带上必填选项的命令 */
export function exampleCommand({ generator, name, options }: Generator): string {
  const required = Object.entries(options)
    .filter(([, option]) => option.required === true)
    .map(([key]) => ` --set ${key}=<值>`)
  return `pnpm ruleo generate ${generator} ${shellWord(name.example)}${required.join('')}`
}

function target(generator: Generator): string {
  if (generator.base === 'root') return '仓库根目录'
  if ('files' in generator) return '目标包的目录'
  const versions = Object.keys(generator.frameworks).join('、')
  return `目标包的目录，按包的框架选 ${versions} 版本`
}

/** 名字里常有 zsh 会当成通配符的 `[id]`：带这类字符时加上单引号，复制过去能直接运行 */
function shellWord(word: string): string {
  return /^[\w./@-]+$/u.test(word) ? word : `'${word.replaceAll("'", String.raw`'\''`)}'`
}

/** 终端里占几格：汉字和全角标点两格（选项的值可能是中文） */
function displayWidth(text: string): number {
  let width = 0
  for (const character of text) width += (character.codePointAt(0) ?? 0) >= 0x2e_80 ? 2 : 1
  return width
}

const STATUS_LABELS: Record<FileStatus, string> = {
  create: '新建',
  unchanged: '已存在且相同',
  conflict: '冲突',
}

/** 生成结果：每个文件一行，最后提示接着检查。有冲突时不写文件，也不用它 */
export function formatFiles(files: readonly PlannedFile[], style: Style): string {
  const width = Math.max(...files.map((file) => displayWidth(STATUS_LABELS[file.status])))
  const lines = files.map((file) => {
    const label = STATUS_LABELS[file.status]
    const padded = `${label}${' '.repeat(width - displayWidth(label))}`
    return `  ${file.status === 'create' ? style.good(padded) : style.muted(padded)}  ${file.path}`
  })
  return ['', ...lines, '', `  ${CHECK_HINT}`].join('\n')
}
