/** 把文字写进 sh 命令 */

/** 单引号里只有单引号要转义 */
export function shellQuote(text: string): string {
  return `'${text.replaceAll("'", String.raw`'\''`)}'`
}

/** 给人复制的命令里的一个参数：用不着引号的原样写。skill 的目录名由团队仓库决定，不能让它拼出别的命令 */
export function shellWord(text: string): string {
  return /^[\p{L}\p{N}_.:@/-]+$/u.test(text) ? text : shellQuote(text)
}
