export function fail(): never {
  // expect: unicorn/new-for-builtins, unicorn/throw-new-error
  throw Error('boom')
}

export function hasItem(list: string[], item: string): boolean {
  // expect: unicorn/prefer-includes
  return list.indexOf(item) !== -1
}

export function kind(value: number): string {
  let label = 'many'
  // expect: unicorn/prefer-switch
  if (value === 1) {
    label = 'one'
  } else if (value === 2) {
    label = 'two'
  } else if (value === 3) {
    label = 'three'
  }
  return label
}

export function emptyValue(): unknown {
  // expect: unicorn/no-null
  return null
}

// 下面的写法不报错：规则推荐的替代写法要 ES2023 之后的 API，@ruleo/ts-config 的类型库里没有
export function groupByLength(words: string[]): Map<number, string[]> {
  const groups = new Map<number, string[]>()
  for (const word of words) {
    const group = groups.get(word.length) ?? []
    group.push(word)
    groups.set(word.length, group)
  }
  return groups
}

export function union(first: Set<string>, second: Set<string>): Set<string> {
  return new Set([...first, ...second])
}

export function longKeys(map: Map<string, number>): string[] {
  return [...map.keys()].filter((key) => key.length > 3)
}

export function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

// ES2023 的 API 两边都认：lint 要求 toSorted，类型库里也有
export function sorted(list: number[]): number[] {
  return list.toSorted((a, b) => a - b)
}
