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
