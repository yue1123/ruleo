import { debounce } from 'es-toolkit'

export const save = debounce((text: string) => {
  localStorage.setItem('draft', text)
}, 300)
