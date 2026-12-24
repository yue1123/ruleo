export function isEqual(a: number, b: number): boolean {
  // expect: eqeqeq
  return a == b
}

// expect: max-params
export function sum(a: number, b: number, c: number, d: number, f: number): number {
  return a + b + c + d + f
}

export function greet(name: string): string {
  // expect: prefer-template
  return 'Hello, ' + name
}

export function later(): void {
  // expect: no-implied-eval
  setTimeout('isEqual(1, 2)', 10)
}

export function log(): void {
  // expect: no-console
  console.log('debug')
}

export function swallow(run: () => void): void {
  try {
    run()
    // expect: no-empty
  } catch {}
}

export function ignore(run: () => void): void {
  try {
    run()
  } catch {
    // 写明原因就不报：失败了不影响结果
  }
}
