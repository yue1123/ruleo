import { debounce } from 'es-toolkit'

export const save = debounce((text: string) => {
  localStorage.setItem('draft', text)
}, 300)

/** 名字里带 lodash 的其他包不受影响 */
export function loadToolkit(): Promise<unknown> {
  return import('es-toolkit')
}
