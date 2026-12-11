// expect: no-restricted-imports
import { debounce } from 'lodash-es'

export const save = debounce((text: string) => {
  localStorage.setItem('draft', text)
}, 300)
