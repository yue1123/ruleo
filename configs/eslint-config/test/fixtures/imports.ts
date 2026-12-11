// expect: import/no-duplicates
import { basename } from 'node:path'
import { readFileSync } from 'node:fs'
// expect: import/no-duplicates, perfectionist/sort-named-imports
import { dirname, join } from 'node:path'

export const file = readFileSync(join(dirname('.'), basename('a')))
