import { frame } from '@ruleo/frame'

export function followScroll(bar: HTMLElement, content: HTMLElement): void {
  let progress = 0
  frame.read(() => {
    progress = content.scrollTop / content.scrollHeight
  })
  frame.render(() => {
    bar.style.transform = `scaleX(${progress})`
  })
}
