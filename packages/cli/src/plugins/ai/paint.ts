/** 上色：上不上由内核决定（`mode.color`） */

import { styleText } from 'node:util'

import type { Mode } from '../../index.ts'

export type Paint = (format: Parameters<typeof styleText>[0], text: string) => string

export function painter({ color }: Mode): Paint {
  return (format, text) => (color ? styleText(format, text, { validateStream: false }) : text)
}
