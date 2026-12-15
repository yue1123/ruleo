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
    unsupportedTransports: ['sse'],
  },
}

export function isToolId(value: string): value is ToolId {
  return (TOOL_IDS as readonly string[]).includes(value)
}
