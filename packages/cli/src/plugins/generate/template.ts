/**
 * 渲染一个模板文件：路径里的 `__变量__` 和内容里的 `<%= 变量 %>` 换成值，文件名末尾的 `.template` 去掉。
 *
 * - 路径用 `__变量__`（Nx 的写法，Windows 上也能做文件名）；内容只认 `<%= 变量 %>`，`<%` 开头的其他写法
 *   （`<% if`、`<%-`）报错：不支持逻辑，模板就是目标文件本来的样子。不用 `{{ }}`（和 Vue 模板的插值冲突），
 *   也不用 `[[ ]]`（和 vue-router 的可选参数冲突）
 * - 变量后面可以接一个变换：`name.pascal`、`path.kebab`
 * - 用到没定义的变量、不认识的变换时报错，指出文件和占位符：这是模板仓库的问题，模板仓库的 CI 应该拦下
 */

import { camelCase, kebabCase, pascalCase, constantCase } from 'es-toolkit'

import { generateError } from './errors.ts'

/** 模板里能用的变量：`path`、`name` 和生成器的每个选项 */
export type Variables = ReadonlyMap<string, string>

/** 生成器模板目录里的一个文件 */
export interface TemplateFile {
  /** 相对模板目录，用 / 分隔 */
  path: string
  /** 相对模板仓库根目录：报错时指给模板作者 */
  source: string
  content: string
}

/** Map 而不是对象：`.constructor` 这样的写法不会找到原型上的东西 */
const TRANSFORMS = new Map<string, (text: string) => string>([
  ['pascal', pascalCase],
  ['camel', camelCase],
  ['kebab', kebabCase],
  ['constant', constantCase],
])

/** 变量名，后面可以接一个 `.变换` */
const EXPRESSION = String.raw`[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z]+)?`
const PATH_PLACEHOLDER = new RegExp(`__(${EXPRESSION})__`, 'gu')
const TEMPLATE_SUFFIX = '.template'

/** 渲染出的路径相对模板目录，由调用方接到基准目录后面 */
export function renderTemplate(
  file: TemplateFile,
  variables: Variables,
): { path: string; content: string } {
  const name = file.path.endsWith(TEMPLATE_SUFFIX)
    ? file.path.slice(0, -TEMPLATE_SUFFIX.length)
    : file.path
  const renderedPath = name.replaceAll(PATH_PLACEHOLDER, (placeholder, expression: string) =>
    evaluate(expression, variables, `${file.source} 的文件名里的 ${placeholder}`),
  )
  return { path: renderedPath, content: renderContent(file, variables) }
}

function renderContent({ content, source }: TemplateFile, variables: Variables): string {
  // 粘连匹配：从每个 `<%` 的位置起必须正好是一个 `<%= 变量 %>`
  const placeholder = new RegExp(String.raw`<%=[ \t]*(${EXPRESSION})[ \t]*%>`, 'uy')
  let output = ''
  let copied = 0
  for (let start = content.indexOf('<%'); start !== -1; start = content.indexOf('<%', copied)) {
    const where = `${source} 第 ${String(lineOf(content, start))} 行`
    placeholder.lastIndex = start
    const match = placeholder.exec(content)
    if (match?.[1] === undefined) {
      throw templateError(
        `在模板仓库里把 ${where}的 ${snippet(content, start)} 改成 <%= 变量 %>：模板只认这一种写法，不支持逻辑。`,
      )
    }
    output += content.slice(copied, start) + evaluate(match[1], variables, `${where}的 ${match[0]}`)
    copied = start + match[0].length
  }
  return output + content.slice(copied)
}

function evaluate(expression: string, variables: Variables, where: string): string {
  const [name = '', transform] = expression.split('.', 2)
  const value = variables.get(name)
  if (value === undefined) {
    throw templateError(
      `在模板仓库里改 ${where}：没有 ${name} 这个变量，能用的有 ${Array.from(variables, ([key]) => key).join('、')}。`,
    )
  }
  if (transform === undefined) return value
  const apply = TRANSFORMS.get(transform)
  if (apply === undefined) {
    const known = Array.from(TRANSFORMS.keys(), (key) => `.${key}`).join('、')
    throw templateError(`在模板仓库里改 ${where}：没有 .${transform} 这个变换，能用的有 ${known}。`)
  }
  return apply(value)
}

function lineOf(content: string, index: number): number {
  return content.slice(0, index).split('\n').length
}

/** 报错里引用的那一段：到 `%>` 或行尾为止，太长时截断 */
function snippet(content: string, start: number): string {
  const lineEnd = content.indexOf('\n', start)
  const line = content.slice(start, lineEnd === -1 ? undefined : lineEnd)
  const close = line.indexOf('%>')
  const piece = close === -1 ? line : line.slice(0, close + 2)
  return piece.length > 40 ? `${piece.slice(0, 40)}…` : piece
}

function templateError(message: string): Error {
  return generateError('TEMPLATE_INVALID', message)
}
