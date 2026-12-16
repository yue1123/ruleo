/**
 * 每个 AI 工具把 rules、skills、MCP 放在哪、用什么格式：所有按工具区分的事实只写在这张表里，别处不按工具分支。
 * 路径相对「落点」：workspace 是项目根目录，user 是家目录。没写的就是这个工具在这个范围里不支持，同步时跳过。
 *
 * 位置和格式照 Tencent/teamai-cli 的工具描述符（packages/tool-<工具>/src/definitions.ts），不同的地方：
 * - Claude Code 的项目级 skills 写 `.claude/skills`、MCP 写 `.mcp.json`（teamai 写在 ~/.claude.json 按项目的那一份里）
 * - Codex 在项目里没有规则目录，teamai 用 SessionStart hook 注入；这里写进项目 AGENTS.md 里一段有标记的区域
 * - Cursor 的 skills，teamai 标的是「不知道读不读」，这里不写
 * - Antigravity 的项目级 MCP，teamai 标的也是「不知道读不读」，照它的文档写 `.agents/mcp_config.json`
 *   （https://antigravity.google/docs/mcp，「不支持 SSE」也写在这一页）
 * - hooks 的位置、事件、格式照各工具的官方文档（2026-12-16 核对），写在每个工具的 hooks 字段旁边
 * - Codex 只支持 stdio 和 Streamable HTTP（https://developers.openai.com/codex/mcp，源码的 `McpServerTransportConfig` 也只有这两种）
 */

export const TOOL_IDS = ['claude', 'cursor', 'copilot', 'codex', 'antigravity'] as const

export type ToolId = (typeof TOOL_IDS)[number]

export type Scope = 'user' | 'workspace'

/** 规则文件的写法，见 rules.ts 的 renderRule */
export type RuleFormat = 'antigravity' | 'copilot' | 'cursor' | 'verbatim'

/** MCP 服务的传输方式 */
export const TRANSPORTS = ['stdio', 'http', 'sse'] as const

export type Transport = (typeof TRANSPORTS)[number]

/** MCP 条目的写法，见 mcp.ts */
export type McpFormat = 'antigravity' | 'claude' | 'codex' | 'copilot' | 'cursor'

/** 团队的 hook 能用的事件，名字用 Claude Code 的；各工具自己的名字在 `hooks.events` */
export const HOOK_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Stop',
  'PreCompact',
] as const

export type HookEvent = (typeof HOOK_EVENTS)[number]

/** hook 条目的写法，见 hook-file.ts */
export type HookFormat = 'antigravity' | 'copilot' | 'cursor' | 'nested'

/**
 * hook 配置写在谁的目录下：
 * - project：项目根目录
 * - main-project：主检出里对应的目录（工具在 worktree 里也从主检出读）
 * - main-repository：主检出的 git 仓库根目录
 */
export type HookAnchor = 'main-project' | 'main-repository' | 'project'

interface HooksDescriptor {
  format: HookFormat
  workspace: { file: string; anchor: HookAnchor }
  user: { file: string }
  /** 支持哪些事件，和它自己的名字；没写的不支持，不写给它并警告 */
  events: Partial<Record<HookEvent, string>>
  /** 工具自己还要使用者信任一次才会运行：在工具里输入什么 */
  trustCommand?: string
  /** 别的工具也读这份配置：它们运行 hook 时设了哪些环境变量（每个工具一个） */
  otherReaders?: readonly string[]
}

type RulesTarget =
  /** 一条规则一个文件，放在 directory 里 */
  | { channel: 'directory'; directory: string; format: RuleFormat }
  /** 没有规则目录：全部规则拼成一段，写进 file 里有标记的区域 */
  | { channel: 'agents-md'; file: string }

interface McpTarget {
  file: string
  format: McpFormat
}

interface PerScope<Value> {
  workspace?: Value
  user?: Value
}

export interface ToolDescriptor {
  /** 给人看的名字 */
  label: string
  /** 相对家目录：这个目录在就算装了。ruleo 从不替没装的工具建目录 */
  home: string
  rules: PerScope<RulesTarget>
  /** skills 目录，每个 skill 一个子目录 */
  skills: PerScope<string>
  mcp: PerScope<McpTarget>
  hooks: HooksDescriptor
  /** 它不支持的传输方式：这样的服务不写给它，并警告 */
  unsupportedTransports?: readonly Transport[]
}

export const TOOLS: Record<ToolId, ToolDescriptor> = {
  claude: {
    label: 'Claude Code',
    home: '.claude',
    rules: {
      workspace: { channel: 'directory', directory: '.claude/rules', format: 'verbatim' },
      user: { channel: 'directory', directory: '.claude/rules', format: 'verbatim' },
    },
    skills: { workspace: '.claude/skills', user: '.claude/skills' },
    mcp: {
      workspace: { file: '.mcp.json', format: 'claude' },
      user: { file: '.claude.json', format: 'claude' },
    },
    // https://code.claude.com/docs/en/hooks；settings.local.json 在 git 仓库里是仓库根目录那份、worktree 里是
    // 主检出那份：https://code.claude.com/docs/en/settings
    hooks: {
      format: 'nested',
      workspace: { file: '.claude/settings.local.json', anchor: 'main-repository' },
      user: { file: '.claude/settings.json' },
      events: {
        SessionStart: 'SessionStart',
        SessionEnd: 'SessionEnd',
        UserPromptSubmit: 'UserPromptSubmit',
        PreToolUse: 'PreToolUse',
        PostToolUse: 'PostToolUse',
        Stop: 'Stop',
        PreCompact: 'PreCompact',
      },
      // Cursor：https://docs.grok.com/build/agents-window/reference/third-party-hooks（CURSOR_VERSION 也写在文档里）；
      // Copilot：https://docs.github.com/en/copilot/reference/hooks-reference（COPILOT_PROJECT_DIR 文档没写，照 teamai 的
      // claude-hook-host.ts，它没有了就会运行两次）
      otherReaders: ['CURSOR_VERSION', 'COPILOT_PROJECT_DIR'],
    },
  },
  cursor: {
    label: 'Cursor',
    home: '.cursor',
    rules: {
      workspace: { channel: 'directory', directory: '.cursor/rules', format: 'cursor' },
      user: { channel: 'directory', directory: '.cursor/rules', format: 'cursor' },
    },
    skills: {},
    mcp: {
      workspace: { file: '.cursor/mcp.json', format: 'cursor' },
      user: { file: '.cursor/mcp.json', format: 'cursor' },
    },
    // https://docs.grok.com/build/agents-window/hooks（cursor.com/docs/hooks 跳到这里）
    hooks: {
      format: 'cursor',
      workspace: { file: '.cursor/hooks.json', anchor: 'project' },
      user: { file: '.cursor/hooks.json' },
      events: {
        SessionStart: 'sessionStart',
        SessionEnd: 'sessionEnd',
        UserPromptSubmit: 'beforeSubmitPrompt',
        PreToolUse: 'preToolUse',
        PostToolUse: 'postToolUse',
        Stop: 'stop',
        PreCompact: 'preCompact',
      },
    },
  },
  copilot: {
    label: 'GitHub Copilot',
    home: '.copilot',
    rules: {
      workspace: { channel: 'directory', directory: '.github/instructions', format: 'copilot' },
      user: { channel: 'directory', directory: '.copilot/instructions', format: 'copilot' },
    },
    skills: { workspace: '.github/skills', user: '.copilot/skills' },
    mcp: {
      workspace: { file: '.github/mcp.json', format: 'copilot' },
      user: { file: '.copilot/mcp-config.json', format: 'copilot' },
    },
    // https://docs.github.com/en/copilot/reference/hooks-reference：目录下每个 .json 都读，ruleo 独占一个
    hooks: {
      format: 'copilot',
      workspace: { file: '.github/hooks/ruleo.json', anchor: 'project' },
      user: { file: '.copilot/hooks/ruleo.json' },
      events: {
        SessionStart: 'sessionStart',
        SessionEnd: 'sessionEnd',
        UserPromptSubmit: 'userPromptSubmitted',
        PreToolUse: 'preToolUse',
        PostToolUse: 'postToolUse',
        Stop: 'agentStop',
        PreCompact: 'preCompact',
      },
    },
  },
  codex: {
    label: 'Codex',
    home: '.codex',
    rules: {
      workspace: { channel: 'agents-md', file: 'AGENTS.md' },
      user: { channel: 'agents-md', file: '.codex/AGENTS.md' },
    },
    // 和 Antigravity 在项目里共用 .agents/skills：同一个文件只写一次
    skills: { workspace: '.agents/skills', user: '.agents/skills' },
    mcp: {
      workspace: { file: '.codex/config.toml', format: 'codex' },
      user: { file: '.codex/config.toml', format: 'codex' },
    },
    // https://learn.chatgpt.com/docs/hooks；worktree 里读主检出对应目录的那份，每条 hook 要先在 /hooks 里信任
    hooks: {
      format: 'nested',
      workspace: { file: '.codex/hooks.json', anchor: 'main-project' },
      user: { file: '.codex/hooks.json' },
      events: {
        SessionStart: 'SessionStart',
        SessionEnd: 'SessionEnd',
        UserPromptSubmit: 'UserPromptSubmit',
        PreToolUse: 'PreToolUse',
        PostToolUse: 'PostToolUse',
        Stop: 'Stop',
        PreCompact: 'PreCompact',
      },
      trustCommand: '/hooks',
    },
    // 只写了 url 的它一律按 Streamable HTTP 连
    unsupportedTransports: ['sse'],
  },
  antigravity: {
    label: 'Antigravity',
    home: '.gemini/config',
    rules: {
      workspace: { channel: 'directory', directory: '.agents/rules', format: 'antigravity' },
      user: { channel: 'directory', directory: '.gemini/config/rules', format: 'antigravity' },
    },
    skills: { workspace: '.agents/skills', user: '.gemini/config/skills' },
    mcp: {
      workspace: { file: '.agents/mcp_config.json', format: 'antigravity' },
      user: { file: '.gemini/config/mcp_config.json', format: 'antigravity' },
    },
    // https://antigravity.google/docs/hooks：没有会话结束、提交提示词、压缩前
    hooks: {
      format: 'antigravity',
      workspace: { file: '.agents/hooks.json', anchor: 'project' },
      user: { file: '.gemini/config/hooks.json' },
      events: {
        SessionStart: 'SessionStart',
        PreToolUse: 'PreToolUse',
        PostToolUse: 'PostToolUse',
        Stop: 'Stop',
      },
    },
    unsupportedTransports: ['sse'],
  },
}

export function isToolId(value: string): value is ToolId {
  return (TOOL_IDS as readonly string[]).includes(value)
}

/** 给人看的一串名字 */
export function labelsOf(tools: Iterable<ToolId>): string {
  return Array.from(tools, (tool) => TOOLS[tool].label).join('、')
}

/** 这个工具从哪些目录读规则和 skill，相对落点 */
export function resourceDirectories(tool: ToolId, scope: Scope): string[] {
  const { rules, skills } = TOOLS[tool]
  const target = rules[scope]
  return [target?.channel === 'directory' ? target.directory : undefined, skills[scope]].filter(
    (directory) => directory !== undefined,
  )
}
