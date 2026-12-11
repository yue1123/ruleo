// expect: @typescript-eslint/no-explicit-any
export function getName(input: any): string {
  return input.name
}
