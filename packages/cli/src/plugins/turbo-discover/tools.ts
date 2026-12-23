/**
 * 工具识别表：按命令和参数判断一段命令属于哪一类（类别的含义见 `types.ts` 的 `Category`）。
 *
 * 新增工具时在 `TOOLS` 里加一条，并在 `test/turbo-discover/tools.test.ts` 里加用例。
 * 产出目录：命令行写了就用写的；没写时按工具的默认值推断，工具的配置文件改过产出目录时以实际为准。
 * 依据里会写明是哪一种（见 `buildOutput`）。
 */

import path from 'node:path'

import type { Classification } from './types.ts'

/** 一段命令：工具名（去掉了路径）和它后面的参数 */
interface Invocation {
  args: string[]
  tool: string
}

/** tsc / vue-tsc 实际生效的输出设置（由 `tsc --showConfig` 得到） */
export type TsconfigInspection =
  { error: string } | { noEmit: true } | { noEmit: false; outputDirectories: string[] }

export interface ToolContext {
  /** 运行 `<tool> -p <project> --showConfig`，读出是否输出文件、输出到哪里（目录相对包目录） */
  inspectTsconfig: (tool: string, project: string) => Promise<TsconfigInspection>
}

type ToolRule = (
  invocation: Invocation,
  context: ToolContext,
) => Classification | Promise<Classification>

export function result(
  category: Classification['category'],
  reason: string,
  outputs: string[] = [],
): Classification {
  return { category, outputs, reasons: [reason] }
}

/** 是否带了某个参数（`--flag`、`--flag=value` 都算；`--flag=false` 是明确关掉，不算） */
function hasFlag({ args }: Invocation, ...flags: string[]): boolean {
  return args.some((argument) =>
    flags.some(
      (flag) =>
        argument === flag || (argument.startsWith(`${flag}=`) && argument !== `${flag}=false`),
    ),
  )
}

/** 参数的值：`--flag value` 或 `--flag=value` */
function flagValue({ args }: Invocation, ...flags: string[]): string | undefined {
  for (const [index, argument] of args.entries()) {
    for (const flag of flags) {
      if (argument === flag) return args[index + 1]
      if (argument.startsWith(`${flag}=`)) return argument.slice(flag.length + 1)
    }
  }
  return undefined
}

/**
 * 这些工具常见的、后面跟着值的参数（`--mode staging`）：值不算子命令。
 * 只收各工具里含义一致的长参数和 `-c`（都是配置文件），短参数在不同工具里含义不同，不收。
 */
const VALUE_FLAGS = new Set([
  '-c',
  '--base',
  '--config',
  '--config-dir',
  '--dir',
  '--environment',
  '--host',
  '--logLevel',
  '--mode',
  '--outDir',
  '--out-dir',
  '--output-dir',
  '--output-path',
  '--port',
  '--project',
  '--reporter',
  '--root',
])

/** 常见的不带值的参数：后面的参数是子命令 */
const BOOLEAN_FLAGS = new Set(['--force', '--run', '--strictPort', '--watch', '-w'])

/** 看不出参数后面跟着的是它的值还是子命令；由 `classifyTool` 接住，整段命令归为「看不出来」 */
class AmbiguousArguments extends Error {
  override name = 'AmbiguousArguments'
}

/**
 * 第 n 个位置参数（子命令、目录等）：跳过 `-` 开头的参数和常见参数的值。
 * 前面有不认识的参数、且它后面跟着不以 `-` 开头的参数时，分不清那是参数的值还是子命令，抛 `AmbiguousArguments`。
 */
function positional({ args, tool }: Invocation, index = 0): string | undefined {
  const found: string[] = []
  for (let position = 0; position < args.length && found.length <= index; position += 1) {
    const argument = args[position]!
    if (argument === '--') {
      found.push(...args.slice(position + 1))
      break
    }
    if (!argument.startsWith('-')) {
      found.push(argument)
      continue
    }
    const next = args[position + 1]
    if (next === undefined || argument.includes('=') || BOOLEAN_FLAGS.has(argument)) continue
    if (VALUE_FLAGS.has(argument)) {
      position += 1
    } else if (!next.startsWith('-')) {
      throw new AmbiguousArguments(
        `看不出 ${tool} 的 ${argument} 后面的 ${next} 是参数的值还是子命令`,
      )
    }
  }
  return found[index]
}

/** 目录 → turbo 的 outputs glob；目录不在包内时返回 undefined */
function outputGlob(directory: string): string | undefined {
  const normalized = path.posix.normalize(directory.replaceAll('\\', '/')).replace(/\/+$/, '')
  if (normalized === '..' || normalized.startsWith('../') || path.posix.isAbsolute(normalized))
    return undefined
  return normalized === '.' ? '**' : `${normalized}/**`
}

/** 产出到某个目录的构建；目录在包外时 turbo 缓存不了，交给人判断 */
function buildTo(directory: string, reason: string, extraOutputs: string[] = []): Classification {
  const glob = outputGlob(directory)
  if (!glob) return result('unknown', `产出目录 ${directory} 不在包目录内，turbo 缓存不了`)
  return result('build', `${reason}，产出 ${glob}`, [glob, ...extraOutputs])
}

/**
 * 产出目录可以在命令行上指定的构建：写了就用写的，没写用工具的默认目录。
 * 依据里写明是哪一种：默认值是推断的，配置文件可能改过；命令行写的是确定的。
 * `root` 是命令行上写的项目根目录，产出目录相对它（没写时就是包目录）。
 */
function buildOutput(
  invocation: Invocation,
  options: { flags: string[]; fallback: string; action: string; inferred: string; root?: string },
): Classification {
  const { flags, fallback, action, inferred, root = '.' } = options
  const inRoot = (directory: string): string =>
    path.posix.isAbsolute(directory) ? directory : path.posix.join(root, directory)
  const directory = flagValue(invocation, ...flags)
  const used = flags.find((flag) => hasFlag(invocation, flag)) ?? flags[0] ?? ''
  return directory === undefined
    ? buildTo(inRoot(fallback), `${action}（${inferred}）`)
    : buildTo(inRoot(directory), `${action}（产出目录是命令行的 ${used} 指定的）`)
}

const check = (reason = '只做检查，不产出文件'): Classification => result('check', reason)
const persistent = (reason: string): Classification => result('persistent', `${reason}，会一直运行`)
const sideEffect = (reason: string): Classification => result('side-effect', reason)

/** `--fix` 一类参数会改源码，否则只是检查 */
function fixOrCheck(...fixFlags: string[]): ToolRule {
  return (invocation) =>
    hasFlag(invocation, ...fixFlags) ? sideEffect('自动修复会改源码') : check()
}

/** 检查结果写到文件的不能按「不产出文件」缓存：命中缓存时文件不会恢复，交给人判断 */
function checkOrReport(invocation: Invocation, ...flags: string[]): Classification {
  const file = flagValue(invocation, ...flags)
  return file === undefined || file === '-' ? check() : result('unknown', `结果写到文件 ${file}`)
}

/** 既能自动修复、又能把结果写到文件的检查工具（ESLint、stylelint） */
const fixOrReport: ToolRule = (invocation) =>
  hasFlag(invocation, '--fix')
    ? sideEffect('自动修复会改源码')
    : checkOrReport(invocation, '--output-file', '-o')

/** 带子命令的开发工具：`preview` 一类是本地预览服务，其余是开发服务器 */
function developmentServer(
  command: string | undefined,
  previewCommands = ['preview'],
): Classification {
  return persistent(previewCommands.includes(command ?? '') ? '本地预览服务' : '开发服务器')
}

/** x18n 只读、只打印的命令：不改文件，也不是检查（没有失败一说） */
const X18N_QUERIES = new Set(['status', 'keys', 'get', 'search', 'usages', 'locales', 'doctor'])
/** x18n 改语言文件或代码的命令 */
const X18N_WRITES = new Set([
  'set',
  'apply',
  'rename',
  'delete',
  'fill',
  'format',
  'translate',
  'extract',
  'review',
  'init',
  'migrate',
])

/** x18n（i18n 文案）：check 是检查，ui 是本地服务；不写命令时是 status */
function x18n(invocation: Invocation): Classification {
  const command = positional(invocation) ?? 'status'
  if (command === 'check') {
    if (hasFlag(invocation, '--watch')) return persistent('监听模式')
    if (hasFlag(invocation, '--fix', '--update-baseline')) {
      return sideEffect('--fix 会改语言文件，--update-baseline 会改 baseline 文件')
    }
    return checkOrReport(invocation, '--output')
  }
  if (command === 'ui') return persistent('本地界面服务')
  if (X18N_QUERIES.has(command)) return result('skip', `x18n ${command} 只查询、打印结果`)
  if (X18N_WRITES.has(command)) return sideEffect(`x18n ${command} 会改语言文件或代码`)
  return result('unknown', `看不出 x18n ${command} 会不会产出文件或修改源码`)
}

/** 只做检查的工具 */
const checkOnly: ToolRule = () => check()

/** `i18n` 不会到这里：它转给了 x18n，按 x18n 判断（classify.ts 的 FORWARDERS） */
const ruleoCategory: ToolRule = (invocation) => {
  const command = positional(invocation)
  if (command === 'turbo-discover') return result('skip', '检查整个仓库的 turbo 配置，不按包缓存')
  if (command === 'check') return result('skip', '由 ruleo 调度各项检查，那些检查各自判断')
  const subject = command === undefined ? 'ruleo' : `ruleo ${command}`
  return result('unknown', `看不出 ${subject} 会不会产出文件或修改源码`)
}

/** 运行自定义脚本的工具：看不出脚本会做什么 */
const customScript: ToolRule = ({ tool }) =>
  result('unknown', `用 ${tool} 运行自定义脚本，看不出它会不会产出文件或修改源码`)

const typescript: ToolRule = async (invocation, context) => {
  if (hasFlag(invocation, '--watch', '-w')) return persistent('监听模式')
  if (hasFlag(invocation, '--build', '-b')) {
    return result('unknown', 'tsc --build 的产出由各个被引用的 tsconfig 决定，看不出来')
  }
  // tsc 的开关后面可以跟着写 false：盖掉 tsconfig 里的 noEmit，照样产出文件
  const isEmitForced = flagValue(invocation, '--noEmit') === 'false'
  if (!isEmitForced && hasFlag(invocation, '--noEmit')) return check('带了 --noEmit，只做类型检查')
  const outDirectory = flagValue(invocation, '--outDir')
  if (outDirectory) return buildTo(outDirectory, '编译（产出目录是命令行的 --outDir 指定的）')
  const project = flagValue(invocation, '--project', '-p') ?? 'tsconfig.json'
  const inspection = await context.inspectTsconfig(invocation.tool, project)
  if ('error' in inspection)
    return result('unknown', `读不出 ${project} 的设置：${inspection.error}`)
  if (inspection.noEmit) {
    return isEmitForced
      ? result('unknown', `--noEmit false 盖掉了 ${project} 的 noEmit，看不出产出到哪里`)
      : check(`${project} 设置了 noEmit，只做类型检查`)
  }
  if (inspection.outputDirectories.length === 0) {
    return result('unknown', `${project} 没有 outDir，编译出的 .js 会写在源码旁边`)
  }
  const globs = inspection.outputDirectories.map((directory) => outputGlob(directory))
  if (globs.includes(undefined))
    return result('unknown', `${project} 的输出目录不在包目录内，turbo 缓存不了`)
  return result('build', `按 ${project} 编译，产出 ${globs.join('、')}`, globs as string[])
}

const vitest: ToolRule = (invocation) => {
  const command = positional(invocation)
  const isRunsOnce =
    command === 'run' ||
    command === 'bench' ||
    command === 'list' ||
    hasFlag(invocation, '--run', '--no-watch') ||
    invocation.args.includes('--watch=false')
  if (!isRunsOnce || command === 'watch' || command === 'dev' || hasFlag(invocation, '--watch')) {
    return persistent('不带 run 时是监听模式')
  }
  if (hasFlag(invocation, '--update', '-u')) return sideEffect('-u 会改写快照文件')
  if (hasFlag(invocation, '--coverage', '--coverage.enabled')) {
    return buildOutput(invocation, {
      flags: ['--coverage.reportsDirectory'],
      fallback: 'coverage',
      action: '带覆盖率的测试',
      inferred: '按 vitest 默认的 coverage 目录推断',
    })
  }
  return check('运行测试')
}

const jest: ToolRule = (invocation) => {
  if (hasFlag(invocation, '--watch', '--watchAll')) return persistent('监听模式')
  if (hasFlag(invocation, '--updateSnapshot', '-u')) return sideEffect('-u 会改写快照文件')
  if (hasFlag(invocation, '--coverage'))
    return buildOutput(invocation, {
      flags: ['--coverageDirectory'],
      fallback: 'coverage',
      action: '带覆盖率的测试',
      inferred: '按 jest 默认的 coverage 目录推断',
    })
  return check('运行测试')
}

/** 删除、移动、复制文件 */
const fileOperation: ToolRule = ({ tool }) => sideEffect(`${tool} 会删除或改动文件`)

const TOOLS: Record<string, ToolRule> = {
  // ── 构建 ──
  vite: (invocation) => {
    const command = positional(invocation)
    if (command === 'build') {
      if (hasFlag(invocation, '--watch', '-w')) return persistent('监听模式')
      // vite build docs：紧跟在后面的是项目根目录。隔着别的参数时分不清是不是那个参数的值，不猜
      const root = invocation.args[invocation.args.indexOf('build') + 1]
      return buildOutput(invocation, {
        ...(root !== undefined && !root.startsWith('-') && { root }),
        flags: ['--outDir'],
        fallback: 'dist',
        action: '构建',
        inferred: '按 vite 默认的 dist 推断，vite.config 改过 build.outDir 时以实际为准',
      })
    }
    if (command === 'optimize') return sideEffect('预构建依赖，写入 node_modules')
    return developmentServer(command)
  },
  vitepress: (invocation) => {
    const command = positional(invocation)
    if (command !== 'build') return developmentServer(command, ['preview', 'serve'])
    const root = positional(invocation, 1) ?? '.'
    return buildOutput(invocation, {
      flags: ['--outDir'],
      fallback: path.posix.join(root, '.vitepress/dist'),
      action: '构建文档站',
      inferred: '按 vitepress 默认的 .vitepress/dist 推断',
    })
  },
  tsdown: (invocation) => {
    if (hasFlag(invocation, '--watch', '-w')) return persistent('监听模式')
    return buildOutput(invocation, {
      flags: ['--out-dir', '-d'],
      fallback: 'dist',
      action: '打包',
      inferred: '按 tsdown 默认的 dist 推断，tsdown.config 改过 outDir 时以实际为准',
    })
  },
  tsup: (invocation) => {
    if (hasFlag(invocation, '--watch')) return persistent('监听模式')
    return buildOutput(invocation, {
      flags: ['--out-dir', '-d'],
      fallback: 'dist',
      action: '打包',
      inferred: '按 tsup 默认的 dist 推断',
    })
  },
  tsc: typescript,
  'vue-tsc': typescript,
  webpack: (invocation) => {
    const command = positional(invocation)
    if (command === 'serve' || hasFlag(invocation, '--watch', '-w'))
      return persistent('开发服务器或监听模式')
    return buildOutput(invocation, {
      flags: ['--output-path', '-o'],
      fallback: 'dist',
      action: '构建',
      inferred: '按 webpack 默认的 dist 推断',
    })
  },
  rollup: (invocation) => {
    if (hasFlag(invocation, '--watch', '-w')) return persistent('监听模式')
    const directory = flagValue(invocation, '--dir', '-d')
    if (directory) return buildTo(directory, '打包')
    const file = flagValue(invocation, '--file', '-o')
    if (file) return buildTo(path.posix.dirname(file), '打包')
    return result('unknown', 'rollup 的产出写在 rollup.config 里，看不出来')
  },
  next: (invocation, context) => {
    const command = positional(invocation)
    if (command === 'build') return buildTo('.next', '构建', ['!.next/cache/**'])
    if (command === 'lint') return fixOrCheck('--fix')(invocation, context)
    return persistent(command === 'start' ? '生产服务' : '开发服务器')
  },
  nuxt: (invocation) => {
    const command = positional(invocation)
    if (command === 'build' || command === 'generate') return buildTo('.output', '构建')
    if (command === 'prepare') return sideEffect('生成 .nuxt 下的类型文件')
    if (command === 'typecheck') return check()
    return developmentServer(command)
  },
  astro: (invocation) => {
    const command = positional(invocation)
    if (command === 'build') {
      return buildOutput(invocation, {
        root: flagValue(invocation, '--root') ?? '.',
        flags: ['--outDir'],
        fallback: 'dist',
        action: '构建',
        inferred: '按 astro 默认的 dist 推断',
      })
    }
    if (command === 'check') return check()
    return developmentServer(command)
  },
  storybook: (invocation) => {
    const command = positional(invocation)
    if (command === 'build') {
      return buildOutput(invocation, {
        flags: ['--output-dir', '-o'],
        fallback: 'storybook-static',
        action: '构建 Storybook',
        inferred: '按 storybook 默认的 storybook-static 推断',
      })
    }
    return persistent('Storybook 开发服务器')
  },
  'config-inspector': (invocation) => {
    if (positional(invocation) === 'build') {
      return buildOutput(invocation, {
        flags: ['--outDir'],
        fallback: '.eslint-config-inspector',
        action: '生成静态页面',
        inferred: '按 config-inspector 默认的 .eslint-config-inspector 推断',
      })
    }
    return persistent('本地查看服务')
  },

  // ── 检查 ──
  eslint: fixOrReport,
  oxlint: fixOrCheck('--fix', '--fix-suggestions', '--fix-dangerously'),
  stylelint: fixOrReport,
  knip: fixOrCheck('--fix'),
  x18n,
  prettier: (invocation) =>
    hasFlag(invocation, '--write', '-w') ? sideEffect('--write 会改源码') : check(),
  depcruise: (invocation) => checkOrReport(invocation, '--output-to', '-f'),
  vitest,
  jest,
  playwright: (invocation) => {
    const command = positional(invocation)
    if (command === 'test') {
      if (hasFlag(invocation, '--ui')) return persistent('交互式界面')
      if (
        hasFlag(invocation, '--update-snapshots', '-u') &&
        flagValue(invocation, '--update-snapshots', '-u') !== 'none'
      )
        return sideEffect('--update-snapshots 会改写快照文件')
      return check('运行端到端测试')
    }
    if (command === 'install') return sideEffect('下载浏览器')
    return persistent('交互式工具')
  },
  'svelte-check': (invocation) =>
    hasFlag(invocation, '--watch') ? persistent('监听模式') : check(),
  publint: checkOnly,
  attw: checkOnly,
  secretlint: checkOnly,
  'size-limit': checkOnly,
  ruleo: ruleoCategory,
  ru: ruleoCategory,
  lefthook: (invocation) => {
    const command = positional(invocation)
    if (['dump', 'validate', 'version'].includes(command ?? '')) return check()
    return sideEffect(
      command === 'run' ? '运行 Git hooks，可能自动修复并重新暂存文件' : '改动 Git hooks',
    )
  },

  // ── 有副作用 ──
  rimraf: fileOperation,
  rm: fileOperation,
  del: fileOperation,
  'del-cli': fileOperation,
  cp: fileOperation,
  mv: fileOperation,
  mkdir: fileOperation,
  changeset: () => sideEffect('改动版本号和变更记录'),

  // ── 不归 turbo 管 ──
  turbo: () => result('skip', '由 turbo 调度其他任务，那些任务各自判断'),
  echo: () => result('skip', '只打印文字'),

  // ── 运行自定义脚本 ──
  node: customScript,
  tsx: customScript,
  'ts-node': customScript,
  bun: customScript,
  deno: customScript,
  bash: customScript,
  sh: customScript,
  zsh: customScript,
  python: customScript,
  python3: customScript,
}

/** 按工具识别表判断一段命令；不认识的工具、分不清子命令时归为「看不出来」 */
export async function classifyTool(
  tool: string,
  parameters: string[],
  context: ToolContext,
): Promise<Classification> {
  const rule = TOOLS[tool]
  if (!rule) return result('unknown', `不认识 ${tool}，看不出它会不会产出文件或修改源码`)
  try {
    return await rule({ args: parameters, tool }, context)
  } catch (error) {
    if (error instanceof AmbiguousArguments) return result('unknown', error.message)
    throw error
  }
}
