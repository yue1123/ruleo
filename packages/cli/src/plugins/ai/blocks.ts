/**
 * 文件里一段有标记的区域（`<!-- …:start -->` 到 `<!-- …:end -->`，`.git/info/exclude` 里是 `# …`）：
 * 只改区域里面，外面一个字节都不动。照 teamai 的 instruction-targets.ts：
 *
 * - 没有标记：加在文件末尾，和前面的内容隔一个空行
 * - 恰好一对、顺序对：原地替换；要删时连同它和前后内容之间的空行一起去掉
 * - 标记不成对、重复、顺序反了：整个文件不动，由调用方报出来让人手动修
 */

export type BlockEdit =
  /** 改后的全文；区域删掉后文件里什么都不剩时是空字符串 */
  { kind: 'edited'; text: string } | { kind: 'malformed' }

/**
 * `text` 是文件原文（不存在时 undefined），`block` 是区域的全文（含标记，不带末尾换行），
 * undefined 表示要删掉这段区域。
 */
export function editBlock(
  text: string | undefined,
  block: string | undefined,
  markers: { start: string; end: string },
): BlockEdit {
  const source = text ?? ''
  const starts = occurrences(source, markers.start)
  const ends = occurrences(source, markers.end)
  if (starts.length === 0 && ends.length === 0) {
    if (block === undefined) return { kind: 'edited', text: source }
    const before = source.trimEnd()
    return { kind: 'edited', text: before === '' ? `${block}\n` : `${before}\n\n${block}\n` }
  }
  const [start] = starts
  const [end] = ends
  if (
    start === undefined ||
    end === undefined ||
    starts.length !== 1 ||
    ends.length !== 1 ||
    end < start
  ) {
    return { kind: 'malformed' }
  }
  const head = source.slice(0, start)
  const tail = source.slice(end + markers.end.length)
  if (block !== undefined) return { kind: 'edited', text: `${head}${block}${tail}` }
  const before = head.replace(/\s+$/u, '')
  const after = tail.replace(/^\s+/u, '')
  if (before === '') return { kind: 'edited', text: after }
  return { kind: 'edited', text: after === '' ? `${before}\n` : `${before}\n\n${after}` }
}

function occurrences(text: string, marker: string): number[] {
  const found: number[] = []
  for (let index = text.indexOf(marker); index !== -1; index = text.indexOf(marker, index + 1)) {
    found.push(index)
  }
  return found
}
