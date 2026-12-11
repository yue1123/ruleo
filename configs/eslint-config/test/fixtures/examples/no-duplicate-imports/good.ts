import { dirname, basename } from 'node:path'

export const parent = dirname(basename('/a/b'))
