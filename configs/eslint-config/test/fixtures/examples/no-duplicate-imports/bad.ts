// expect: import/no-duplicates
import { dirname } from 'node:path'
// expect: import/no-duplicates
import { basename } from 'node:path'

export const parent = dirname(basename('/a/b'))
