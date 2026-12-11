export type { ReportOptions } from './report.ts'
export type { DiscoverOptions } from './discover.ts'
export type { Override, Settings } from './settings.ts'
export type {
  Fix,
  Verdict,
  Category,
  DeclaredTask,
  ScriptReport,
  Classification,
  DiscoverResult,
} from './types.ts'

export { discover } from './discover.ts'
export { DiscoverError } from './settings.ts'
export { formatReport, CATEGORY_LABELS } from './report.ts'
