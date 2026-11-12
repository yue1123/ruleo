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
