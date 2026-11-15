/** 把包名拆成 scope 和名字：名字单独成块，换行时优先在 scope 之后断开（见 PackageName.vue） */
export function splitName(name: string): { scope: string; base: string } {
  const match = /^(@[^/]+\/)(.+)$/.exec(name)
  return match ? { scope: match[1] ?? '', base: match[2] ?? name } : { scope: '', base: name }
}
