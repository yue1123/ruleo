export type { ComposedTemplate } from './compose.ts'
export type { Manifest, Template } from './manifest.ts'
export type { TemplateProvenance } from './provenance.ts'
export type { FileChange, UpgradeConflict } from './upgrade.ts'
export type { ConflictKind, OpenConflict } from './conflicts.ts'
export type { GenerateResult, GenerateOptions } from './generate.ts'
export type { CheckOptions, SourceStatus, SourceVersion } from './latest.ts'
export type {
  FetchOptions,
  SourceOrigin,
  ChosenSource,
  FetchedSource,
  SourceSetting,
} from './source.ts'
export { TemplateError } from './errors.ts'
export { assertGitAvailable } from './git.ts'
export { PROJECT_CONFIG_FILE } from './provenance.ts'
export { checkSource, compareUrlOf } from './latest.ts'
export { readManifest, MANIFEST_FILE, SCHEMA_VERSION } from './manifest.ts'
export { PathRegistry, composeTemplate, listTemplateFiles } from './compose.ts'
export { DEFAULT_REF, fetchSource, chooseSource, DEFAULT_SOURCE } from './source.ts'
export { isMerging, openConflicts, conflictedFiles, registerConflicts } from './conflicts.ts'
export {
  planUpgrade,
  applyUpgrade,
  holdStarters,
  upgradePatch,
  hasUncommittedChanges,
} from './upgrade.ts'
export {
  generate,
  renderTemplate,
  writeNewDirectory,
  validateProjectName,
  checkTargetDirectory,
} from './generate.ts'
