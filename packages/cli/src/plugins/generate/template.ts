/**
 * 渲染一个模板文件：路径里的 `__变量__` 和内容里的 `<%= 变量 %>` 换成值，文件名末尾的 `.template` 去掉。
 *
 * - 路径用 `__变量__`（Nx 的写法，Windows 上也能做文件名）；内容只认 `<%= 变量 %>`，`<%` 开头的其他写法
 *   （`<% if`、`<%-`）报错：不支持逻辑，模板就是目标文件本来的样子。不用 `{{ }}`（和 Vue 模板的插值冲突），
 *   也不用 `[[ ]]`（和 vue-router 的可选参数冲突）
 * - 变量后面可以接一个变换：`name.pascal`、`path.kebab`
 * - 测试工具约定的目录名 `__tests__`、`__mocks__` 等原样保留；其他 `__x__` 都当成变量，拼错时才报得出来
 * - 不是 UTF-8 的文件（图片、字体）内容原样复制，只换路径
 * - 用到没定义的变量、不认识的变换时报错，指出文件和占位符：这是模板仓库的问题，模板仓库的 CI 应该拦下
 */

import { TRANSFORMS } from './case.ts'
import { generateError } from './errors.ts'

/** 模板里能用的变量：`path`、`name`、`directory` 和生成器的每个选项 */
export type Variables = ReadonlyMap<string, string>

/** 生成器模板目录里的一个文件 */
export interface TemplateFile {
  /** 相对模板目录，用 / 分隔 */
  path: string
  /** 相对模板仓库根目录：报错时指给模板作者 */
  source: string
  /** 文本是字符串；不是 UTF-8 的文件是原来的字节 */
  content: string | Buffer
  /** 模板仓库里能直接执行（脚本） */
  isExecutable: boolean
}

/** 变量名，后面可以接一个 `.变换` */
const EXPRESSION = String.raw`[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z]+)?`
const PATH_PLACEHOLDER = new RegExp(`__(${EXPRESSION})__`, 'gu')
/** 写成 `__x__` 但不是变量的目录名（Jest、Vitest 的约定）；声明了同名的选项时还是变量 */
const LITERAL_NAMES = new Set(['tests', 'mocks', 'snapshots', 'fixtures'])
/** 每个 `<%` 都匹配到；后面不是完整的 `<%= 变量 %>` 时只匹配这两个字符，没有捕获组 */
const CONTENT_PLACEHOLDER = new RegExp(String.raw`<%(?:=[ \t]*(${EXPRESSION})[ \t]*%>)?`, 'gu')
const TEMPLATE_SUFFIX = '.template'

/** 渲染出的路径相对模板目录，由调用方接到基准目录后面 */
export function renderTemplate(
  file: TemplateFile,
  variables: Variables,
): { path: string; content: string | Buffer } {
  const name = file.path.endsWith(TEMPLATE_SUFFIX)
    ? file.path.slice(0, -TEMPLATE_SUFFIX.length)
    : file.path
  const renderedPath = name.replaceAll(PATH_PLACEHOLDER, (placeholder, expression: string) =>
    LITERAL_NAMES.has(expression) && !variables.has(expression)
      ? placeholder
      : evaluate(expression, variables, `${file.source} 的文件名里的 ${placeholder}`),
  )
  const { source, content } = file
  return {
    path: renderedPath,
    content: typeof content === 'string' ? renderContent(content, source, variables) : content,
  }
}

function renderContent(content: string, source: string, variables: Variables): string {
  return content.replaceAll(
    CONTENT_PLACEHOLDER,
    (placeholder, expression: string | undefined, start: number) => {
      const where = `${source} 第 ${String(lineOf(content, start))} 行`
      if (expression === undefined) {
        throw templateError(
          `在模板仓库里把 ${where}的 ${snippet(content, start)} 改成 <%= 变量 %>：模板只认这一种写法，不支持逻辑。`,
        )
      }
      return evaluate(expression, variables, `${where}的 ${placeholder}`)
    },
  )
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
