/**
 * 控制字符（终端的转义序列）和看不见的格式字符（把后面的字倒过来显示的 U+202E、零宽字符、行分隔符）：
 * 能让人看到的和实际的内容不一样
 */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u

export function hasHidden(text: string): boolean {
  return HIDDEN.test(text)
}

/** 看不见的字符写成看得见的样子，换行和制表符除外：不能让内容在终端里把自己藏起来 */
export function visible(text: string): string {
  return text.replaceAll(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (char) => {
    if (char === '\n' || char === '\t') return char
    const code = (char.codePointAt(0) ?? 0).toString(16)
    return code.length > 2 ? String.raw`\u{${code}}` : String.raw`\x${code.padStart(2, '0')}`
  })
}
