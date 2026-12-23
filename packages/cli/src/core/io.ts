/**
 * 内核和进程之间的接口：内核不直接读 process，要用的都从这里拿。
 * 真实运行时由进程外壳 src/shell.ts 接到进程上，测试里由 src/testing.ts 接到内存里的字符串上。
 */

import type { Self, Terminal, RuleoLinks, Foreground } from '../api/context.ts'

export interface Io {
  cwd: string
  env: Readonly<Record<string, string | undefined>>
  /** 这个 ruleo 自己在哪（见 Context 的 self） */
  self: Self
  /** 提示里让人运行的 ruleo 怎么写（见 api/ruleo-command.ts）；不给时是 `pnpm ruleo` */
  command?: string
  /** stdin 和 stdout 都接着终端时才有 */
  terminal: Terminal | undefined
  /** stdout 接着终端：结果是给人看的，可以上色（stdin 接着管道也不影响） */
  stdoutIsTTY: boolean
  /** stderr 接着终端时才有，大小随时读（窗口会变）：运行中的显示画在这里；重定向到文件时使用者看不到，也不该提示 */
  stderrTerminal: { readonly columns: number; readonly rows: number } | undefined
  /** Ctrl+C 或进程被终止时触发 */
  signal: AbortSignal
  /** 这次运行的结果，整个运行只写一次 */
  stdout: (text: string) => void
  /** 日志、调试信息和报错，随时写 */
  stderr: (text: string) => void
  /** 把终端交给子进程，等它退出（见 Context 的 foreground） */
  foreground: Foreground
  /** 在后台再起一个 ruleo 就返回，不等它、不看结果。只有真实运行时才有：测试里不能悄悄起进程、联网 */
  background?: (argv: string[]) => void
  /** ruleo 自己的地址（文档站、仓库）。不给时读包里的 package.json；测试里给假的 */
  links?: RuleoLinks
}

/** 环境变量算不算打开：没设、空字符串、0、false 都算没开 */
export function isEnabled(value: string | undefined): boolean {
  return value !== undefined && !['', '0', 'false'].includes(value.toLowerCase())
}

/**
 * agent 运行命令时会设的环境变量（2026-12-16 核对）。和 @ruleo/lefthook-config 的 risky-paths.sh 用同一份清单，
 * 两边要一起改（test/agent-variables.test.ts 守着）。只收「agent 运行的命令里有、人在同一个编辑器的终端里自己敲命令时没有」的，
 * 每个都要有来源；查过、不能用的写在 docs/guide/git-hooks/ai-agents.md#detect。
 */
export const AGENT_VARIABLES = [
  // 几个工具共同的约定：Claude Code、VS Code 里的 agent
  // （https://github.com/microsoft/vscode/blob/8791bb7b117c5cb6c4c7a55e51668ed14a0f6dc0/src/vs/platform/chat/common/aiAgentEnv.ts#L12-L24）
  'AI_AGENT',
  // Claude Code：https://code.claude.com/docs/en/env-vars
  'CLAUDECODE',
  // Cursor 的编辑器和 CLI：https://cursor.com/docs/agent/tools/terminal.md
  'CURSOR_AGENT',
  // Codex，开不开沙箱都有；使用者自己的 `!命令` 没有：
  // https://github.com/openai/codex/blob/b0e2a7c8fc160e6bd1fead67665ae899b671854f/codex-rs/core/src/unified_exec/process_manager.rs#L103
  'CODEX_CI',
  // Copilot CLI：https://github.com/github/copilot-cli/blob/dbd7932d17edc8a8d17c0784eded8b73a65e1ba9/changelog.md?plain=1#L5641
  'COPILOT_CLI',
  // VS Code 里的 Copilot：
  // https://github.com/microsoft/vscode/blob/8791bb7b117c5cb6c4c7a55e51668ed14a0f6dc0/src/vs/workbench/contrib/terminalContrib/chatAgentTools/browser/toolTerminalCreator.ts#L151-L161
  'COPILOT_AGENT',
  // Antigravity：官方文档没写，在它发布的 CLI 1.5.31 和编辑器 2.10.0 的 shell 集成脚本里看到的，
  // 使用者贴的环境变量里也有：https://github.com/google-antigravity/antigravity-cli/issues/1927
  'ANTIGRAVITY_AGENT',
] as const

/** 由 agent 运行 */
export function isAgent(environment: Io['env']): boolean {
  return AGENT_VARIABLES.some((name) => isEnabled(environment[name]))
}

/** 是人在运行：不是 agent，也不在 CI 里。还要看要用的那个流接没接着终端 */
export function isHumanRun(environment: Io['env']): boolean {
  return !isAgent(environment) && !isEnabled(environment.CI)
}

/** 有人在终端前面：可以提问，也可以提示和这条命令无关的事（有新版本） */
export function isInteractive({ env, terminal }: Io): boolean {
  return terminal !== undefined && isHumanRun(env)
}

/**
 * 文字要不要上色：只在人对着终端看的时候上。`isTTY` 是要写的那一个（stdout 或 stderr）接没接着终端。
 * 接着管道或文件、由 agent 运行时不上色（颜色码对程序和模型都是干扰）。
 * 环境变量按通行的约定：`FORCE_COLOR` 写了就听它的（0 / false 是关），`NO_COLOR` 非空、`TERM=dumb` 是关。
 */
export function shouldColor(environment: Io['env'], isTTY: boolean): boolean {
  const forced = environment.FORCE_COLOR
  if (forced !== undefined && forced !== '') return isEnabled(forced)
  if ((environment.NO_COLOR ?? '') !== '' || environment.TERM === 'dumb') return false
  return isTTY && !isAgent(environment)
}
