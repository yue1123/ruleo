/** 控制字符写成看得见的样子：不能让内容里的转义序列在终端里把自己藏起来 */
export function visible(text: string): string {
  return text.replaceAll(/[^\P{Cc}\n\t]/gu, (char) => {
    const code = char.codePointAt(0) ?? 0
    return String.raw`\x${code.toString(16).padStart(2, '0')}`
  })
}
