/** 文字输出的颜色，按用途起名。不上色时原样返回：管道那头的程序和 agent 读到的是纯文本 */

import { styleText } from 'node:util'

export interface Style {
  /** 小标题、每一块的名字 */
  title: (text: string) => string
  /** 表格第一列：层名、包的目录 */
  key: (text: string) => string
  /** 次要的文字：说明、分隔符 */
  muted: (text: string) => string
  /** 要留意的：还没建的目录、被替换的规则 */
  warn: (text: string) => string
  /** 认出来的框架 */
  good: (text: string) => string
}

export function createStyle(isColored: boolean): Style {
  // validateStream: false：要不要上色内核已经判断过了（mode.color），不让 Node 再去看 process.stdout
  const paint = (format: Parameters<typeof styleText>[0]) => (text: string) =>
    isColored ? styleText(format, text, { validateStream: false }) : text
  return {
    title: paint('bold'),
    key: paint('cyan'),
    muted: paint('dim'),
    warn: paint('yellow'),
    good: paint('green'),
  }
}
