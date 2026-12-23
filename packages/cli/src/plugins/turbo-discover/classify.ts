/**
 * 判断一个脚本属于哪一类：拆成几段命令，逐段查工具识别表，再按「最严格的那段」合并。
 */

import path from 'node:path'

import type { Segment } from './shell.ts'
import type { ToolContext } from './tools.ts'
import type { Override } from './settings.ts'
import type { Category, Classification } from './types.ts'

import { parseScript } from './shell.ts'
import { result, classifyTool } from './tools.ts'
import { SETTINGS_KEY, fromOverride } from './settings.ts'

export interface ScriptContext extends ToolContext {
  /** 本包 package.json 的 turboDiscover.scripts */
  scriptOverrides: Record<string, Override>
  /** 本包的全部脚本（脚本里 `pnpm xxx` 调用本包其他脚本时展开） */
  scripts: Record<string, string>
  /** 根目录和本包 turboDiscover.tools 合并后的结果 */
  toolOverrides: Record<string, Override>
}

/** 包管理器自动执行的生命周期脚本，不归 turbo 管 */
const LIFECYCLE_SCRIPTS = new Set([
  'dependencies',
  'install',
  'pack',
  'postinstall',
  'postpack',
  'postpublish',
  'postversion',
  'preinstall',
  'prepack',
  'prepare',
  'prepublish',
  'prepublishOnly',
  'publish',
  'preversion',
  'version',
])

/**
 * 合并几段命令的结果时，越靠后越优先：有一段改源码，整个脚本就不能缓存；
 * 有一段看不出来，整个脚本就看不出来；有一段产出文件，整个脚本就要写 outputs。
 */
const PRECEDENCE: Category[] = ['skip', 'check', 'build', 'unknown', 'persistent', 'side-effect']

/** 包管理器调用其他包、或在整个工作区执行的参数 */
const WORKSPACE_FLAGS = [
  '--filter',
  '-F',
  '--recursive',
  '-r',
  '--workspace-root',
  '-w',
  '--dir',
  '-C',
]

const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn'])

/** 包管理器直接运行一个命令（而不是脚本） */
const EXEC_COMMANDS = new Set(['dlx', 'exec', 'x'])

/** 只是转手运行后面命令的前缀 */
const RUNNER_PREFIXES = new Set(['bunx', 'cross-env', 'npx'])

const RULEO_FORWARDS = { i18n: 'x18n' }

/** 把后面的参数原样转给项目里另一个工具的命令：命令 → 子命令 → 被转发的工具。`ru` 是 `ruleo` 的简称 */
const FORWARDERS: Record<string, Record<string, string>> = {
  ruleo: RULEO_FORWARDS,
  ru: RULEO_FORWARDS,
}

/** 改动依赖、发布的包管理器命令 */
const PACKAGE_MANAGER_SIDE_EFFECTS = new Set([
  'add',
  'i',
  'install',
  'link',
  'pack',
  'publish',
  'remove',
  'rm',
  'uninstall',
  'up',
  'update',
])

export async function classifyScript(
  script: string,
  context: ScriptContext,
  stack: string[] = [],
): Promise<Classification> {
  const override = context.scriptOverrides[script]
  if (override) return fromOverride(override, `package.json 的 ${SETTINGS_KEY}.scripts 里写了它`)
  if (LIFECYCLE_SCRIPTS.has(script))
    return result('skip', `${script} 是包管理器的生命周期脚本，由包管理器自动执行`)
  const command = context.scripts[script] ?? ''
  const parsed = parseScript(command)
  if ('error' in parsed) return result('unknown', `脚本${parsed.error}，看不出它做了什么`)
  const segments = await Promise.all(
    parsed.segments.map((segment) => classifySegment(segment, context, [...stack, script])),
  )
  if (segments.length === 0) return result('skip', '空脚本')
  return combine(segments)
}

/** 按优先级合并：只保留决定最终类别的那几段的依据，产出取并集 */
function combine(parts: Classification[]): Classification {
  const category = parts
    .map((part) => part.category)
    .reduce((a, b) => (PRECEDENCE.indexOf(a) >= PRECEDENCE.indexOf(b) ? a : b))
  const deciding = parts.filter((part) => part.category === category)
  return {
    category,
    outputs: category === 'build' ? [...new Set(deciding.flatMap((part) => part.outputs))] : [],
    reasons: deciding.flatMap((part) => part.reasons),
  }
}

async function classifySegment(
  segment: Segment,
  context: ScriptContext,
  stack: string[],
): Promise<Classification> {
  const argv = stripPrefixes(segment.argv)
  const label = `\`${describe(segment.argv)}\``
  if ('error' in argv) return result('unknown', `${label}：${argv.error}`)
  if (argv.length === 0) return result('skip', `${label}：只设置了环境变量`)
  const [command, ...parameters] = argv as [string, ...string[]]
  const tool = path.basename(command)
  let classification = await classifyInvocation(tool, parameters, context, stack)
  // 展开的本包脚本已经带了自己的命令说明，只在前面加上调用它的命令
  classification = {
    ...classification,
    reasons: classification.reasons.map((reason) => `${label}：${reason}`),
  }
  if (segment.redirects.length > 0) {
    classification = combine([
      classification,
      result(
        'unknown',
        `${label}：输出重定向到 ${segment.redirects.join('、')}，看不出这些文件该不该缓存`,
      ),
    ])
  }
  return classification
}

function classifyInvocation(
  invoked: string,
  written: string[],
  context: ScriptContext,
  stack: string[],
): Classification | Promise<Classification> {
  // 原样转发的命令按被转发的工具判断：tools 里给那个工具写的设置也照样生效
  const [tool, parameters] = unwrapForwarder(invoked, written)
  const override = context.toolOverrides[tool]
  if (override)
    return fromOverride(override, `package.json 的 ${SETTINGS_KEY}.tools 里写了 ${tool}`)
  if (PACKAGE_MANAGERS.has(tool)) {
    return classifyPackageManager(tool, parameters, context, stack)
  }
  return classifyTool(tool, parameters, context)
}

/** `ruleo i18n check` → `x18n check`；不是转发的命令原样返回 */
function unwrapForwarder(tool: string, parameters: string[]): [string, string[]] {
  const [subcommand, ...forwarded] = parameters
  const target = subcommand === undefined ? undefined : FORWARDERS[tool]?.[subcommand]
  return target === undefined ? [tool, parameters] : [target, forwarded]
}

async function classifyPackageManager(
  tool: string,
  parameters: string[],
  context: ScriptContext,
  stack: string[],
): Promise<Classification> {
  const [first, ...rest] = parameters
  if (first === undefined) return result('unknown', `只写了 ${tool}`)
  if (WORKSPACE_FLAGS.some((flag) => first === flag || first.startsWith(`${flag}=`))) {
    return result('skip', '在其他包里执行脚本，那些脚本各自判断')
  }
  if (EXEC_COMMANDS.has(first)) {
    const inner = stripPrefixes(rest)
    if ('error' in inner) return result('unknown', inner.error)
    if (inner.length === 0) return result('unknown', `${tool} ${first} 后面没有命令`)
    const [command, ...innerArguments] = inner as [string, ...string[]]
    return classifyInvocation(path.basename(command), innerArguments, context, stack)
  }
  const isRun = first === 'run' || first === 'run-script'
  const script = isRun ? rest[0] : first
  if (script !== undefined && Object.hasOwn(context.scripts, script)) {
    if (stack.includes(script))
      return result('unknown', `脚本互相调用形成了循环（${[...stack, script].join(' → ')}）`)
    const forwarded = isRun ? rest.slice(1) : rest
    if (forwarded.length > 0) {
      return result(
        'unknown',
        `调用本包的 ${script} 时带了参数 ${forwarded.join(' ')}，看不出参数改变了它做的事`,
      )
    }
    const inner = await classifyScript(script, context, stack)
    return { ...inner, reasons: inner.reasons.map((reason) => `调用本包的 ${script} → ${reason}`) }
  }
  if (PACKAGE_MANAGER_SIDE_EFFECTS.has(first)) return result('side-effect', '改动依赖或发布')
  return result('unknown', `看不出 ${tool} ${first} 做了什么`)
}

/**
 * 去掉命令前面不影响判断的部分：环境变量赋值、cross-env、dotenv、npx。
 * 分不清 dotenv 自己的参数和要运行的命令时返回 `error`。
 */
function stripPrefixes(argv: string[]): string[] | { error: string } {
  let rest = argv
  for (;;) {
    const [first] = rest
    if (first === undefined) return rest
    if (/^[A-Za-z_]\w*=/.test(first)) {
      rest = rest.slice(1)
    } else if (RUNNER_PREFIXES.has(first)) {
      rest = rest.slice(1)
      while (rest[0]?.startsWith('-')) rest = rest.slice(1)
    } else if (first === 'dotenv' || first === 'dotenvx') {
      const separator = rest.indexOf('--')
      if (separator !== -1) {
        rest = rest.slice(separator + 1)
      } else if (
        first === 'dotenv' &&
        rest.length > 1 &&
        rest.every((argument) => !argument.startsWith('-'))
      ) {
        // dotenv vite build：后面没有任何 - 开头的参数时，整个就是要运行的命令；
        // 有的话不用 -- 隔开会被 dotenv-cli 当成自己的参数吃掉，看不出实际运行的是什么
        rest = rest.slice(1)
      } else {
        return { error: `没有用 -- 隔开，看不出 ${first} 后面哪部分是要运行的命令` }
      }
    } else {
      return rest
    }
  }
}

/** 报告里展示的命令，过长时截断 */
function describe(argv: string[]): string {
  const text = argv.join(' ')
  return text.length > 48 ? `${text.slice(0, 47)}…` : text
}
