import { readFileSync } from 'node:fs'
// expect: import/no-duplicates, perfectionist/sort-named-imports
import { join, dirname } from 'node:path'
import { basename } from 'node:path'

export const file = readFileSync(join(dirname('.'), basename('a')))
