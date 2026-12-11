export function getName(input: unknown): string {
  if (typeof input === 'object' && input !== null && 'name' in input) {
    return String(input.name)
  }
  return ''
}
