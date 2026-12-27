/**
 * 插件 API 的唯一公开入口：`ruleo.config.ts`、外部插件和内置插件（`src/plugins/`）都只从这里引用。
 * 只做转发，内容在 `src/api/`。
 */

export type { Copy } from './api/clipboard.ts'
export type { Secret } from './api/secrets.ts'
export type { Issue, Result } from './api/command.ts'
export type { OptionSpec, ArgumentsSpec, InferArguments, PositionalSpec } from './api/arguments.ts'
export type {
  Config,
  Plugin,
  NameRule,
  ScriptInfo,
  ProjectConfig,
  GenerateConfig,
  TemplateConfig,
} from './api/plugin.ts'
export type {
  Bugs,
  Mode,
  Self,
  Logger,
  Context,
  Updates,
  Progress,
  Affected,
  Terminal,
  BugRecord,
  Workspace,
  Framework,
  RuleoLinks,
  Foreground,
  InstallKind,
  ReleaseNotes,
  GlobalManager,
  TemplateQuery,
  InstalledRuleo,
  TemplateStatus,
  BugEnvironment,
  TemplateVersion,
  WorkspacePackage,
} from './api/context.ts'
export { isRecord } from './api/guards.ts'
export { UsageError } from './api/errors.ts'
export { suggestion } from './api/suggest.ts'
export { findSecrets } from './api/secrets.ts'
export { compareStrings } from './api/compare.ts'
export { unreachableHint } from './api/network.ts'
export { copyToClipboard } from './api/clipboard.ts'
export { ruleoCommand } from './api/ruleo-command.ts'
export { displayWidth } from './api/display-width.ts'
export { defineRun, defineConfig, definePlugin, defineArguments } from './api/define.ts'
