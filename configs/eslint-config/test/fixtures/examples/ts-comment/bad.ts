export function parse(text: string): number {
  // expect: @typescript-eslint/ban-ts-comment
  // @ts-ignore
  return JSON.parse(text).count
}
