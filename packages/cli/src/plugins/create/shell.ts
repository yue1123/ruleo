/** 给人照着复制运行的命令 */

/**
 * 照着复制就能运行：带空格、引号等的路径加上引号。Windows 的 cmd、PowerShell 都认双引号（文件名里不能有 `"`），
 * 路径分隔符 `\` 不用引；其他系统用 POSIX shell 的单引号，`\` 要引
 */
export function shellQuote(text: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return /^[\w@%+=:,./\\-]+$/u.test(text) ? text : `"${text}"`
  return /^[\w@%+=:,./-]+$/u.test(text) ? text : `'${text.replaceAll("'", String.raw`'\''`)}'`
}

/** 路径：以 - 开头的（合法的包名）会被 cd 和 ruleo 当成参数，前面加上 ./，指的还是同一个目录 */
export function shellPath(text: string, platform: NodeJS.Platform = process.platform): string {
  return shellQuote(text.startsWith('-') ? `./${text}` : text, platform)
}
