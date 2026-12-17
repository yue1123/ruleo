import { it, expect } from 'vitest'

import { shellQuote } from '../../src/plugins/create/shell.ts'

it.each([
  ['apps/web', 'linux', 'apps/web'],
  ['my work/app', 'darwin', "'my work/app'"],
  ["it's/app", 'linux', String.raw`'it'\''s/app'`],
  [String.raw`a\b`, 'linux', String.raw`'a\b'`],
  [String.raw`apps\web`, 'win32', String.raw`apps\web`],
  [String.raw`my work\app`, 'win32', String.raw`"my work\app"`],
  [String.raw`it's\app`, 'win32', String.raw`"it's\app"`],
] as const)('%s（%s）→ %s', (text, platform, quoted) => {
  expect(shellQuote(text, platform)).toBe(quoted)
})
