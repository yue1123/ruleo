// expect: no-restricted-imports
import { debounce } from 'lodash-es'

export const save = debounce((text: string) => {
  localStorage.setItem('draft', text)
}, 300)

/** 用到时才加载，同样不能用 */
export function loadLodash(): Promise<unknown> {
  // expect: no-restricted-syntax
  return import('lodash/debounce')
}
