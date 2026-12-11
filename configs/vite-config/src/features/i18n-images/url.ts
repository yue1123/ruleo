/**
 * 生成文件里指向图片的相对路径，CSS 和 TS 两种生成文件共用。
 */

import path from 'node:path'

import { toPosix } from '../../shared/files.ts'
import { ConventionsError } from '../../shared/errors.ts'

/**
 * 生成文件里写不安全的字符：CSS 的 url() 不加引号时不能有空白、引号、括号、反斜杠，`#`、`?` 会被 Vite 当成 hash 和 query，
 * `%` 会被当成转义。路径里有这些字符时直接报错，不去转义：转义后的写法还会被使用方的 Prettier 改来改去
 */
const UNSAFE_PATH = /[\s"'()\\#?%]/

/**
 * 从生成文件所在目录指向图片的相对路径，以 `./` 或 `../` 开头（`.assets/` 这类以点开头的目录也补上 `./`）。
 * `platform` 只在测试里换成 `path.win32`，模拟 Windows 跨盘符
 */
export function relativeUrl(
  from: string,
  file: string,
  platform: path.PlatformPath = path,
): string {
  const relative = platform.relative(platform.dirname(from), file)
  if (platform.isAbsolute(relative)) {
    throw new ConventionsError(
      `生成文件 ${from} 和图片 ${file} 不在同一个盘上，写不出相对路径：把图片目录（dir）和生成文件（css、ts）放在同一个盘的项目里`,
    )
  }
  const posix = toPosix(relative, platform.sep)
  const url = posix.startsWith('../') ? posix : `./${posix}`
  if (UNSAFE_PATH.test(url)) {
    throw new ConventionsError(
      `生成文件到多语言图片的路径 ${url} 里有空白、引号、括号、#、?、% 或反斜杠，写进 CSS 和 import.meta.glob 不安全：把图片目录（dir）或生成文件（css、ts）放到路径里没有这些字符的位置`,
    )
  }
  return url
}
