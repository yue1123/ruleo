/** 文字输出里的表格：按显示宽度对齐（汉字和全角标点占两格），最后一列不补空格 */

const COLUMN_GAP = '  '

/** `indent` 是每行前面空几格 */
export function formatTable(rows: string[][], indent: number): string {
  const widths: number[] = []
  for (const row of rows) {
    for (const [index, cell] of row.entries()) {
      widths[index] = Math.max(widths[index] ?? 0, displayWidth(cell))
    }
  }
  return rows
    .map((row) => {
      const cells = row.map((cell, index) =>
        index === row.length - 1
          ? cell
          : cell + ' '.repeat((widths[index] ?? 0) - displayWidth(cell)),
      )
      return `${' '.repeat(indent)}${cells.join(COLUMN_GAP)}`.trimEnd()
    })
    .join('\n')
}

/** 终端里占几格。只认得到我们会输出的那些：CJK 的文字和标点、全角字符占两格，其余一格 */
function displayWidth(text: string): number {
  let width = 0
  for (const character of text) {
    width += isWide(character.codePointAt(0) ?? 0) ? 2 : 1
  }
  return width
}

function isWide(codePoint: number): boolean {
  return (
    // 中日韩的标点、假名、注音、统一表意文字（含扩展 A）
    (codePoint >= 0x2e_80 && codePoint <= 0x9f_ff) ||
    // 兼容表意文字
    (codePoint >= 0xf9_00 && codePoint <= 0xfa_ff) ||
    // 全角的字母、数字和标点
    (codePoint >= 0xff_00 && codePoint <= 0xff_60) ||
    (codePoint >= 0xff_e0 && codePoint <= 0xff_e6) ||
    // 扩展 B 以后的表意文字
    (codePoint >= 0x2_00_00 && codePoint <= 0x3_ff_fd)
  )
}
