export function followScroll(bar: HTMLElement, content: HTMLElement): void {
  // expect: no-restricted-globals
  requestAnimationFrame(() => {
    const progress = content.scrollTop / content.scrollHeight
    bar.style.transform = `scaleX(${progress})`
  })
}
