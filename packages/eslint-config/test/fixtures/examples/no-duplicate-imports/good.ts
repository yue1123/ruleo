import { basename, dirname } from 'node:path'

export const parent = dirname(basename('/a/b'))
