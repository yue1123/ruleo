export function hasTag(tags: string[], tag: string): boolean {
  // expect: unicorn/prefer-includes
  return tags.indexOf(tag) !== -1
}
