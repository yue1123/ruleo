export function assertPositive(value: number): void {
  if (value <= 0) {
    // expect: unicorn/new-for-builtins, unicorn/throw-new-error
    throw Error(`expected positive, got ${value}`)
  }
}
