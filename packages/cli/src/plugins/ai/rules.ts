/**
 * 团队仓库里的一份规则（`rules/<名字>.md`，可以在 frontmatter 里写 `paths:` 只对某些文件生效），
 * 按各工具的格式渲染。`paths:` 对应到各工具自己的写法（照 teamai 的 RULE_FORMATS）：
 *
 * | 格式        | 有 paths                                           | 没有 paths            |
 * | ----------- | -------------------------------------------------- | --------------------- |
 * | verbatim    | 原样（Claude Code 自己认 `paths:`）                | 原样                  |
 * | cursor      | `globs: "a, b"` + `alwaysApply: false`（.mdc）     | `alwaysApply: true`   |
 * | copilot     | `applyTo: "a,b"`（.instructions.md）               | `applyTo: "**"`       |
 * | antigravity | `trigger: model_decision` + 说明里写上匹配哪些文件 | `trigger: always_on`  |
 * | AGENTS.md   | 正文前加一行 `Applies to files matching: a, b`     | 正文                  |
 */

import type { RuleFormat } from './tools.ts'

import { pathsOf, normalize, parseFrontmatter } from './frontmatter.ts'

export interface TeamRule {
  /** 文件名去掉 .md */
  name: string
  /** 在团队仓库里的位置：`rules/<名字>.md`、`roles/<角色>/rules/<名字>.md` */
  origin: string
  /** 原文（BOM、CRLF 已经规范掉） */
  source: string
  body: string
  paths: string[]
}

export function parseRule(name: string, source: string, origin = `rules/${name}.md`): TeamRule {
  const text = normalize(source)
  const { data, body } = parseFrontmatter(text)
  return { name, origin, source: text, body, paths: pathsOf(data) }
}

export interface RenderedRule {
  fileName: string
  content: string
}

const EXTENSIONS: Record<RuleFormat, string> = {
  verbatim: '.md',
  cursor: '.mdc',
  copilot: '.instructions.md',
  antigravity: '.md',
}

export function renderRule(format: RuleFormat, rule: TeamRule): RenderedRule {
  const isScoped = rule.paths.length > 0
  const fileName = `${rule.name}${EXTENSIONS[format]}`
  switch (format) {
    case 'verbatim': {
      return { fileName, content: withNewline(rule.source) }
    }
    case 'cursor': {
      const header = isScoped
        ? [`globs: ${JSON.stringify(rule.paths.join(', '))}`, 'alwaysApply: false']
        : ['alwaysApply: true']
      return { fileName, content: document(header, rule.body) }
    }
    case 'copilot': {
      // 不加引号的 `**/*.ts` 在 YAML 里是别名，会解析失败
      const applyTo = JSON.stringify(isScoped ? rule.paths.join(',') : '**')
      return {
        fileName,
        content: document([`applyTo: ${applyTo}`], rule.body),
      }
    }
    case 'antigravity': {
      const header = isScoped
        ? [
            'trigger: model_decision',
            `description: ${JSON.stringify(`Applies when reading or editing files matching ${rule.paths.join(', ')}`)}`,
          ]
        : ['trigger: always_on']
      return { fileName, content: document(header, rule.body) }
    }
  }
}

/** 规则目录里的文件名 → 规则的名字；不是这种格式的规则文件时 undefined */
export function ruleNameOf(format: RuleFormat, fileName: string): string | undefined {
  const extension = EXTENSIONS[format]
  const name = fileName.slice(0, -extension.length)
  return fileName.endsWith(extension) && /^[\w.-]+$/u.test(name) ? name : undefined
}

function document(header: string[], body: string): string {
  return `---\n${header.join('\n')}\n---\n\n${withNewline(body)}`
}

function withNewline(text: string): string {
  return text.endsWith('\n') ? text : `${text}\n`
}

export const RULES_BLOCK_START = '<!-- ruleo:ai:rules:start -->'
export const RULES_BLOCK_END = '<!-- ruleo:ai:rules:end -->'

/**
 * 没有规则目录的工具（Codex）读 AGENTS.md：全部规则拼成一段，放在有标记的区域里。
 * 不能按文件生效，带 `paths:` 的规则前面写一行说明它管哪些文件。没有规则时是 undefined（区域要删掉）。
 */
export function rulesBlock(rules: TeamRule[]): string | undefined {
  const bodies = rules
    .filter((rule) => rule.body !== '')
    .map((rule) => {
      const scope =
        rule.paths.length > 0 ? `Applies to files matching: ${rule.paths.join(', ')}\n` : ''
      return `${scope}${rule.body}`
    })
  if (bodies.length === 0) return undefined
  // 正文里要是出现了标记，下次读的时候区域会在那里被截断：只有标记的那一行去掉
  const body = bodies
    .join('\n\n')
    .split('\n')
    .flatMap((line) => {
      const cleaned = line.replaceAll(RULES_BLOCK_START, '').replaceAll(RULES_BLOCK_END, '')
      return cleaned !== line && cleaned.trim() === '' ? [] : [cleaned]
    })
    .join('\n')
  return [
    RULES_BLOCK_START,
    '<!-- 由 pnpm ruleo ai pull 生成，不要手改：要改就改团队仓库里的 rules/ -->',
    '',
    body,
    '',
    RULES_BLOCK_END,
  ].join('\n')
}
