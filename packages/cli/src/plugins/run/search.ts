/**
 * 搜索脚本：看包名、脚本名和 ruleo.config.ts 里写的说明，不看命令原文（实测把命令原文也算进去，命中率反而下降：
 * 「discover」会先命中命令里写了 turbo-discover 的 turbo:check）。
 *
 * 查询按空格分词，每个词都要命中。每个词按下表最先命中的一行计分，分数加起来排序：
 *
 *   脚本名完全相同 100 > 去掉 `:`、`-` 后相同 90 > 包名完全相同（全名或去掉 `@scope/` 的短名）70
 *   > 某个词完全相同 60 > 某个词的前缀 40 > 子串 20 > 词内的子序列 10 > 说明里的子串 5 > 整串的子序列 3
 *
 * 「词」是包名、脚本名按 `/ : @ - .` 切开的片段。分数相同时，当前目录所在的包排前面，再按原来的顺序；
 * 查询为空时就是这个顺序。
 */

/** 一个可以运行的脚本 */
export interface ScriptEntry {
  package: {
    name: string
    dir: string
    path: string
    isRoot: boolean
    /** package.json 没写 name：name 就是目录，`pnpm --filter` 按它找不到包 */
    isUnnamed?: true
  }
  script: string
  command: string
  /** ruleo.config.ts 里写的说明 */
  description?: string
}

/** 去掉 `@scope/`：`@ruleo/cli` → `cli` */
export function shortName(name: string): string {
  return name.replace(/^@[^/]+\//u, '')
}

/** 匹配到的字符在包名、脚本名里的位置：选择列表用来高亮 */
interface Highlights {
  package: ReadonlySet<number>
  script: ReadonlySet<number>
  description: ReadonlySet<number>
}

export interface Ranked {
  entry: ScriptEntry
  highlights: Highlights
}

type Field = 'package' | 'script' | 'description'

interface Word {
  field: Field
  start: number
  text: string
}

/** 一个脚本里能被搜到的部分，都已经转成小写 */
interface Target {
  name: string
  /** 短名在全名里从哪儿开始：`@ruleo/cli` 是 6，没有 scope 时是 0 */
  shortStart: number
  script: string
  description: string
  /** 小写的说明里第几个码点来自原文的第几个码点：有的字符转小写后变成两个码点（İ → i̇） */
  descriptionOrigin: number[]
  words: Word[]
}

/** 命中的字符：字段和下标 */
type Positions = [Field, number][]

const WORD = /[^\s/:@\-.]+/gu
const LOOSE = /[:-]/gu
const LOOSE_CHARS = new Set([':', '-'])

/** 按分数从高到低：每个词取第一个命中的 */
const TIERS: { score: number; find: (target: Target, token: string) => Positions | undefined }[] = [
  {
    score: 100,
    find: ({ script }, token) => (script === token ? span('script', 0, script) : undefined),
  },
  {
    score: 90,
    find: ({ script }, token) =>
      loose(script) === loose(token)
        ? [...script].flatMap((char, index): Positions =>
            LOOSE_CHARS.has(char) ? [] : [['script', index]],
          )
        : undefined,
  },
  {
    score: 70,
    find: ({ name, shortStart }, token) => {
      if (name === token) return span('package', 0, name)
      return name.slice(shortStart) === token ? span('package', shortStart, token) : undefined
    },
  },
  { score: 60, find: ({ words }, token) => inWord(words, (word) => word.text === token, token) },
  {
    score: 40,
    find: ({ words }, token) => inWord(words, (word) => word.text.startsWith(token), token),
  },
  {
    score: 20,
    find: ({ name, script }, token) => {
      if (name.includes(token)) return span('package', name.indexOf(token), token)
      return script.includes(token) ? span('script', script.indexOf(token), token) : undefined
    },
  },
  {
    score: 10,
    find: ({ words }, token) => {
      for (const word of words) {
        const found = subsequence(
          token,
          [...word.text].map((char, index) => [char, word.field, word.start + index]),
        )
        if (found !== undefined) return found
      }
      return
    },
  },
  {
    // 说明是给人看的一句话，不切词、不做子序列：只认连续的一段，排在名字的各种命中之后
    score: 5,
    find: ({ description, descriptionOrigin }, token) => {
      const index = description.indexOf(token)
      if (index === -1) return
      const lowered = span('description', codePoints(description.slice(0, index)), token)
      // 高亮标在原文上：换回原文里的位置，同一个原文字符只标一次
      const origins = new Set(
        lowered.map(([, position]) => descriptionOrigin[position] ?? position),
      )
      return Array.from(origins, (position): [Field, number] => ['description', position])
    },
  },
  {
    score: 3,
    find: ({ name, script }, token) => {
      // 只有 `:`、`-` 的词去掉这两个字符就空了，空串是任何串的子序列：不算命中
      if (loose(token) === '') return
      const characters = [
        ...[...name].map((char, index): [string, Field, number] => [char, 'package', index]),
        ...[...script].map((char, index): [string, Field, number] => [char, 'script', index]),
      ].filter(([char]) => !LOOSE_CHARS.has(char) && char.trim() !== '')
      return subsequence(loose(token), characters)
    },
  },
]

/**
 * 按查询排序，只留下每个词都命中的。`currentPackage` 是当前目录所在的包名：分数相同时排前面
 */
export function rank(
  entries: readonly ScriptEntry[],
  query: string,
  currentPackage?: string,
): Ranked[] {
  const tokens = query
    .toLowerCase()
    .split(/\s+/u)
    .filter((token) => token !== '')
  const matched: (Ranked & { score: number })[] = []
  for (const entry of entries) {
    const hit = score(toTarget(entry), tokens)
    if (hit !== undefined) matched.push({ entry, ...hit })
  }
  const priority = (entry: ScriptEntry): number => (entry.package.name === currentPackage ? 1 : 0)
  // 排序是稳定的：分数和优先都相同时保持原来的顺序
  return matched
    .toSorted(
      (left, right) => right.score - left.score || priority(right.entry) - priority(left.entry),
    )
    .map(({ entry, highlights }) => ({ entry, highlights }))
}

function score(
  target: Target,
  tokens: string[],
): { score: number; highlights: Highlights } | undefined {
  let total = 0
  const highlights = {
    package: new Set<number>(),
    script: new Set<number>(),
    description: new Set<number>(),
  }
  for (const token of tokens) {
    const hit = firstHit(target, token)
    if (hit === undefined) return undefined
    total += hit.points
    for (const [field, index] of hit.positions) highlights[field].add(index)
  }
  return { score: total, highlights }
}

function firstHit(
  target: Target,
  token: string,
): { points: number; positions: Positions } | undefined {
  for (const { score: points, find } of TIERS) {
    const positions = find(target, token)
    if (positions !== undefined) return { points, positions }
  }
  return undefined
}

function toTarget({ package: { name }, script, description = '' }: ScriptEntry): Target {
  const lowerName = name.toLowerCase()
  const lowerScript = script.toLowerCase()
  const words = (field: Field, text: string): Word[] =>
    Array.from(text.matchAll(WORD), (match) => ({ field, start: match.index, text: match[0] }))
  const lowered = [...description].flatMap((char, index) =>
    [...char.toLowerCase()].map((lower) => ({ lower, index })),
  )
  return {
    name: lowerName,
    shortStart: lowerName.length - shortName(lowerName).length,
    script: lowerScript,
    description: lowered.map(({ lower }) => lower).join(''),
    descriptionOrigin: lowered.map(({ index }) => index),
    words: [...words('package', lowerName), ...words('script', lowerScript)],
  }
}

function loose(text: string): string {
  return text.replaceAll(LOOSE, '')
}

/** 有几个码点：说明里可能有 BMP 以外的字符，高亮按码点标 */
function codePoints(text: string): number {
  let count = 0
  for (const _ of text) count += 1
  return count
}

function span(field: Field, start: number, text: string): Positions {
  return Array.from({ length: codePoints(text) }, (_, offset) => [field, start + offset])
}

function inWord(
  words: Word[],
  isMatch: (word: Word) => boolean,
  token: string,
): Positions | undefined {
  const word = words.find((candidate) => isMatch(candidate))
  return word === undefined ? undefined : span(word.field, word.start, token)
}

/** token 的字符按顺序出现在 characters 里：取最先出现的位置 */
function subsequence(token: string, characters: [string, Field, number][]): Positions | undefined {
  const positions: Positions = []
  let next = 0
  for (const [char, field, index] of characters) {
    if (char !== token[next]) continue
    positions.push([field, index])
    next += 1
    if (next === token.length) return positions
  }
  return token.length === 0 ? [] : undefined
}
