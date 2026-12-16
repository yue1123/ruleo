/**
 * 读随包发布的 CHANGELOG.md。只认「每个版本一个一级或二级标题，标题以版本号开头」，
 * 标题里可以带链接和日期（`## [1.3.0](…) (2026-12-17)`），下面的内容原样给出：
 * 日志由什么工具生成还没定，不依赖某一个工具的格式。
 */

import { gt, lte, valid, rcompare } from 'semver'

import type { ReleaseNotes } from '../../api/context.ts'

const VERSION_HEADING = /^#{1,2} \[?v?(?<version>\d+\.\d+\.\d+(?:-[\d.a-z-]+)?)(?![\w.])/iu

/** 比 `since` 新、到 `current` 为止的各个版本，新的在前；没写 `since` 时只有 `current` 这一个 */
export function releaseNotes(
  markdown: string,
  { since, current }: { since: string | undefined; current: string },
): ReleaseNotes[] {
  return parse(markdown)
    .filter(({ version }) =>
      since === undefined ? version === current : gt(version, since) && lte(version, current),
    )
    .toSorted((left, right) => rcompare(left.version, right.version))
}

function parse(markdown: string): ReleaseNotes[] {
  const sections: { version: string; lines: string[] }[] = []
  for (const line of markdown.split(/\r?\n/u)) {
    const version = VERSION_HEADING.exec(line)?.groups?.version
    // 2026.01.05 这样的日期看着像版本号，不合 semver，拿去比较会抛错
    if (version === undefined || valid(version) === null) sections.at(-1)?.lines.push(line)
    else sections.push({ version, lines: [] })
  }
  return sections.map(({ version, lines }) => ({ version, text: toText(version, lines) }))
}

/** 给终端看：小标题去掉 #，整段缩进，连着的空行并成一行 */
function toText(version: string, lines: string[]): string {
  const body = lines
    .map((line) => line.replace(/^#+ /u, '').trimEnd())
    .join('\n')
    .trim()
    .replaceAll(/\n{3,}/gu, '\n\n')
    .replaceAll(/^(?=.)/gmu, '  ')
  return body === '' ? version : `${version}\n${body}`
}
