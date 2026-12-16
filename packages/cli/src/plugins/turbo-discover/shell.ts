/**
 * 把 package.json 里的脚本拆成依次执行的命令。只处理脚本里常见的写法：
 * 引号、转义、`&&` / `||` / `;` / `|` / `&` 连接、输出重定向；子 shell、命令替换等认不出的写法直接报告。
 */

export interface Segment {
  /** 去掉引号后的参数列表，第一个是命令 */
  argv: string[]
  /** 输出重定向到的文件（`> file`），重定向到 /dev/null 或其他文件描述符的不算 */
  redirects: string[]
}

export type ParsedScript = { error: string } | { segments: Segment[] }

const SEPARATORS = new Set(['&&', '||', ';', '|', '&'])

/** 拆分脚本；遇到不支持的写法时返回 `error` */
export function parseScript(script: string): ParsedScript {
  const tokens = tokenize(script)
  if ('error' in tokens) return tokens
  const segments: Segment[] = []
  let current: Segment = { argv: [], redirects: [] }
  for (let index = 0; index < tokens.list.length; index += 1) {
    const token = tokens.list[index]!
    if (token.operator && SEPARATORS.has(token.value)) {
      if (current.argv.length > 0) segments.push(current)
      current = { argv: [], redirects: [] }
      continue
    }
    if (token.operator) {
      // 重定向：> file、>> file、2> file；>&2 这类指向文件描述符的不算
      const target = tokens.list[index + 1]
      index += 1
      if (!target || target.operator) return { error: `看不懂重定向 ${token.value}` }
      if (token.value.endsWith('<')) continue
      if (!token.value.endsWith('&') && target.value !== '/dev/null') {
        current.redirects.push(target.value)
      }
      continue
    }
    current.argv.push(token.value)
  }
  if (current.argv.length > 0) segments.push(current)
  return { segments }
}

interface Token {
  operator: boolean
  value: string
}

function tokenize(script: string): { error: string } | { list: Token[] } {
  const list: Token[] = []
  let word = ''
  let isInWord = false
  const flush = () => {
    if (isInWord) list.push({ operator: false, value: word })
    word = ''
    isInWord = false
  }
  for (let index = 0; index < script.length; index += 1) {
    const char = script[index]!
    const rest = script.slice(index)
    if (char === "'") {
      const end = script.indexOf("'", index + 1)
      if (end === -1) return { error: '引号没有闭合' }
      word += script.slice(index + 1, end)
      isInWord = true
      index = end
      continue
    }
    if (char === '"') {
      const quoted = readDoubleQuoted(script, index)
      if ('error' in quoted) return quoted
      word += quoted.value
      isInWord = true
      index = quoted.end
      continue
    }
    if (char === '\\') {
      word += script[index + 1] ?? ''
      isInWord = true
      index += 1
      continue
    }
    if (/\s/.test(char)) {
      flush()
      continue
    }
    if (char === '`' || rest.startsWith('$(')) return { error: '用了命令替换' }
    if (char === '(' || char === ')') return { error: '用了子 shell' }
    // 2> 这类带文件描述符的重定向：数字只在单独出现时属于运算符；
    // &> 把两种输出都写到文件，要排在 & 前面认，不然会被当成放到后台运行
    const operator =
      /^(?:&>>?|&&|\|\||[;&<|]|>>?&?)/.exec(rest)?.[0] ??
      (isInWord ? undefined : /^\d>>?&?/.exec(rest)?.[0])
    if (operator) {
      flush()
      list.push({ operator: true, value: operator })
      index += operator.length - 1
      continue
    }
    word += char
    isInWord = true
  }
  flush()
  return { list }
}

/** 读双引号里的内容（处理反斜杠转义），返回内容和右引号的位置 */
function readDoubleQuoted(
  script: string,
  start: number,
): { end: number; value: string } | { error: string } {
  let value = ''
  for (let end = start + 1; end < script.length; end += 1) {
    const char = script[end]!
    if (char === '"') return { end, value }
    if (char === '`' || (char === '$' && script[end + 1] === '(')) return { error: '用了命令替换' }
    if (char === '\\') {
      end += 1
      value += script[end] ?? ''
    } else {
      value += char
    }
  }
  return { error: '引号没有闭合' }
}
