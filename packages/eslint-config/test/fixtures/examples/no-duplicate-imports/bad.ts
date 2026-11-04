// expect: import/no-duplicates
import { basename } from 'node:path'
import { dirname } from 'node:path'

export const parent = dirname(basename('/a/b'))
