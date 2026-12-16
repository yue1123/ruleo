/** 文字在终端里占几列：padEnd 按字符数算，遇到中文和 emoji 会对不齐 */

/** 东亚宽字符：中日韩的文字和标点、假名、谚文、全角的字母和符号 */
const WIDE =
  /[\u{1100}-\u{115F}\u{2E80}-\u{A4CF}\u{AC00}-\u{D7A3}\u{F900}-\u{FAFF}\u{FE30}-\u{FE4F}\u{FF00}-\u{FF60}\u{FFE0}-\u{FFE6}\u{20000}-\u{3FFFD}]/u
/** 默认就画成 emoji 的，或者后面跟着 U+FE0F 要求画成 emoji 的（⚠️） */
const EMOJI = /\p{Emoji_Presentation}|\u{FE0F}/u

/** 中日韩文字、全角符号和 emoji 占两列，其余占一列。`text` 里不能有颜色码 */
export function displayWidth(text: string): number {
  let width = 0
  for (const character of characters(text)) {
    width += EMOJI.test(character) || WIDE.test(character) ? 2 : 1
  }
  return width
}

/** 👨‍👩‍👧 这样几个码点拼成一个的，合起来算一个字符。有 emoji 时才建：第一次用 Intl 要初始化 ICU（约 7ms） */
const emojiSegmenter: { current?: Intl.Segmenter } = {}

function characters(text: string): Iterable<string> {
  if (!EMOJI.test(text)) return text
  emojiSegmenter.current ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  return Array.from(emojiSegmenter.current.segment(text), ({ segment }) => segment)
}
