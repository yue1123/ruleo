/**
 * 测试用的临时 git 仓库：模拟一个「使用方」项目。
 *
 * - `node_modules/@ruleo/lefthook-config` 软链到本包，规则里写死的 `node_modules/@ruleo/lefthook-config/...` 路径照常生效
 * - 只放入调用方指定的工具（`node_modules/.bin/<工具>` 是转发到本包依赖的小脚本），用来模拟「装了 / 没装某个工具」
 * - 用真实的 lefthook 安装 git hooks，测试里执行真实的 `git commit`
 * - 环境变量完全由测试控制：不继承当前会话的 LEFTHOOK_* 和 agent 标识（AGENT_VARIABLES）、用户的全局 git 配置；locale 固定为 UTF-8（与开发者的常见环境一致）
 * - 所有操作都是异步的：测试并发执行（见 vitest.config.ts），同步的 spawnSync 会让它们排队
 */
import type { TestContext } from 'vitest'

import path from 'node:path'
import { test } from 'vitest'
import { homedir } from 'node:os'
import { spawn } from 'node:child_process'
import { AsyncLocalStorage } from 'node:async_hooks'
import { stripVTControlCharacters } from 'node:util'
import { mkdir, mkdtemp, symlink, readFile, writeFile } from 'node:fs/promises'

import { TEMP_ROOT } from './temporary-root.ts'

export const PKG_DIR = path.resolve(import.meta.dirname, '..')
const BIN_DIR = path.join(PKG_DIR, 'node_modules/.bin')
const LEFTHOOK_BIN = path.join(BIN_DIR, 'lefthook')

export type Tool = 'eslint' | 'oxlint' | 'prettier' | 'secretlint' | 'stylelint' | 'turbo'
const ALL_TOOLS: Tool[] = ['eslint', 'oxlint', 'prettier', 'secretlint', 'stylelint', 'turbo']

export interface Result {
  /** stdout + stderr，已去掉颜色码 */
  output: string
  /** 原始输出（含颜色码），用于检查 agent 输出是否无颜色 */
  raw: string
  status: number
  /** 分开的 stdout / stderr（已去掉颜色码）：两个管道交错的顺序不固定，用例记录（Recorder）里分开记录才稳定 */
  stdout: string
  stderr: string
}

export interface RepositoryOptions {
  /** 根目录 lefthook.yml 的内容，默认引用入口并关闭需要 pnpm install 的 lockfile 规则 */
  config?: string
  /** 是否建 git 仓库，默认 true；false 时只有一个空目录，给不调用 git、也不经过 lefthook 的脚本用（如提交信息的规则），省掉建仓库的开销 */
  git?: boolean
  /** 是否把初始文件提交（不走 hooks），默认 true；false 时文件只写入、不暂存，模拟 git init 后还没有任何提交的仓库 */
  initialCommit?: boolean
  /** 根目录 package.json，默认只有 name */
  packageJson?: Record<string, unknown>
  /** 装了哪些工具，默认全部 */
  tools?: Tool[]
}

export const DEFAULT_CONFIG = `extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml
pre-commit:
  exclude_tags: [lockfile]
`

/** agent 工具自动设置的环境变量，risky-paths.sh 据此识别：加了新的要一起加在这里，否则在那个 agent 里跑测试会出错 */
export const AGENT_VARIABLES = [
  'AI_AGENT',
  'CLAUDECODE',
  'CURSOR_AGENT',
  'CODEX_CI',
  'COPILOT_CLI',
  'COPILOT_AGENT',
  'ANTIGRAVITY_AGENT',
]

/** 模拟 agent */
export const AGENT_ENV = { AI_AGENT: 'test-agent' }

/** 跳过 hooks（准备测试数据时用） */
export const NO_HOOKS = { LEFTHOOK: '0' }

/** macOS 没有 C.UTF-8，Linux 不一定装了 en_US.UTF-8 */
const UTF8_LOCALE = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8'

function baseEnvironment(home: string): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(process.env)) {
    // 测试可能在 agent 里运行，不继承它的标识，否则所有用例都按 agent 处理
    if (!/^(?:LEFTHOOK|GIT_)/.test(key) && !AGENT_VARIABLES.includes(key)) environment[key] = value
  }
  return {
    ...environment,
    // pnpm 常由 corepack 提供，它的缓存默认在 $HOME 下。HOME 换成了临时目录，不指回原来的缓存，
    // corepack 每次都会联网下载 pnpm（断网时失败，退出码同样非 0，会让「应当拦下」的用例碰巧通过）
    COREPACK_HOME:
      process.env.COREPACK_HOME ??
      path.join(process.env.XDG_CACHE_HOME ?? path.join(homedir(), '.cache'), 'node/corepack'),
    GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_EDITOR: 'true',
    HOME: home,
    // 开发者的环境通常是 UTF-8。macOS 自带的 bash 3.2 在 UTF-8 locale 下会把紧挨变量的中文字符当成变量名的一部分
    // （"$tool，" → unbound variable），C locale 下反而不出错，所以测试必须用 UTF-8 才能暴露这类问题
    LC_ALL: UTF8_LOCALE,
    LEFTHOOK_BIN,
    TURBO_NO_UPDATE_NOTIFIER: '1',
    // pnpm 有新版本时会打印提示框，让快照随 pnpm 发版而变
    npm_config_update_notifier: 'false',
    TURBO_TELEMETRY_DISABLED: '1',
  }
}

function exec(
  command: string,
  cliArguments: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, cliArguments, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
    let raw = ''
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      raw += chunk
      stdout += chunk
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      raw += chunk
      stderr += chunk
    })
    child.on('error', reject)
    // eslint-disable-next-line unicorn/prefer-default-parameters -- code 可能是 null，默认参数只对 undefined 生效
    child.on('close', (code) =>
      resolve({
        output: stripVTControlCharacters(raw),
        raw,
        status: code ?? 1,
        stderr: stripVTControlCharacters(stderr),
        stdout: stripVTControlCharacters(stdout),
      }),
    )
  })
}

/**
 * 用例记录：每个用例的数据、对临时仓库做了什么（写入、暂存、提交、运行脚本）、得到了什么（退出码、输出），
 * 由 test/case-reporter.ts 在测试结束后逐个打印。临时目录等很长的路径换成简短的占位符
 */
class Recorder {
  /** 每个步骤一组行；命令在调用时就占好位置，并发运行（Promise.all）时也按调用顺序记录 */
  private readonly lines: string[][] = []
  private readonly dirs = new Set<string>()

  addDir(directory: string): void {
    this.dirs.add(directory)
  }

  step(text: string): string[] {
    const entry = [text]
    this.lines.push(entry)
    return entry
  }

  render(): string {
    let text = this.lines.flat().join('\n')
    // 长的路径先替换（仓库目录在 TEMP_ROOT 下）；macOS 的 /var 是 /private/var 的软链，两种写法都会出现
    const longestFirst = [...this.dirs].toSorted((a, b) => b.length - a.length)
    for (const directory of longestFirst) {
      text = text.replaceAll(`/private${directory}`, '<repo>').replaceAll(directory, '<repo>')
    }
    return (
      text
        .replaceAll(`/private${TEMP_ROOT}`, '<tmp>')
        .replaceAll(TEMP_ROOT, '<tmp>')
        .replaceAll(`${PKG_DIR}/`, '')
        // 本机 pnpm / node 的完整安装路径（fnm 等版本管理器下很长）只留命令名
        .replaceAll(/(?:\/[^\s/]+)+\/bin\/(pnpm|npm|node)\b/g, '$1')
    )
  }
}

const recording = new AsyncLocalStorage<Recorder>()
/** 为 true 时不记录步骤（内部的 git 操作、准备测试数据），但仍登记临时目录，用于替换输出里的路径 */
const muted = new AsyncLocalStorage<boolean>()

/** 当前用例的记录器；不记录时为 undefined */
function activeRecorder(): Recorder | undefined {
  return muted.getStore() ? undefined : recording.getStore()
}

function mute<T>(run: () => Promise<T>): Promise<T> {
  return muted.run(true, run)
}

/** 每行加上「  │ 」前缀，与步骤的标题区分开 */
function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => `  │ ${line}`.trimEnd())
    .join('\n')
}

/** 把命令的结果补到它的步骤后面 */
function appendResult(entry: string[], result: Result): void {
  entry.push(`→ 退出码 ${result.status}`)
  const streams = { stdout: result.stdout, stderr: result.stderr }
  for (const [name, text] of Object.entries(streams)) {
    if (text.trim()) entry.push(`  [${name}]`, indent(text.trimEnd()))
  }
}

/** 写入的文件内容：太长的只保留开头（如压缩产物） */
function preview(content: string, max = 200): string {
  const body =
    content.length > max ? `${content.slice(0, max)}…（共 ${content.length} 个字符）` : content
  return indent(body.trimEnd())
}

/** 环境变量的说明：区分人 / agent 提交、跳过 hooks */
function describeEnvironment(environment: NodeJS.ProcessEnv): string {
  const parts = Object.entries(environment).map(([key, value]) => {
    if (key === 'AI_AGENT') return 'agent'
    if (key === 'LEFTHOOK' && value === '0') return '跳过 hooks'
    return `${key}=${value ?? ''}`
  })
  return parts.length > 0 ? `（${parts.join('，')}）` : ''
}

declare module 'vitest' {
  interface TaskMeta {
    /** 用例对临时仓库做了什么、得到了什么，由 test/case-reporter.ts 打印 */
    record?: string
  }
}

/** it.each 一行的数据：字符串用 JSON 写法，换行等字符看得见 */
function describeRow(row: unknown): string {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) return JSON.stringify(row)
  return Object.entries(row)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join('，')
}

async function recorded(
  context: TestContext,
  run: () => Promise<void>,
  row?: { value: unknown },
): Promise<void> {
  const recorder = new Recorder()
  if (row) recorder.step(`用例数据：${describeRow(row.value)}`)
  try {
    await recording.run(recorder, run)
  } finally {
    // 失败的用例也记录，reporter 和失败原因一起打印
    context.task.meta.record = recorder.render()
  }
}

/**
 * 代替 vitest 的 it：记录用例对临时仓库做的操作和结果（见 Recorder），由 test/case-reporter.ts 在测试结束后逐个打印。
 * 用例并发执行，所以用 AsyncLocalStorage 区分每个用例的记录
 */
function recordedIt(name: string, callback: () => Promise<void>): void {
  test(name, (context) => recorded(context, callback))
}
recordedIt.each =
  <T>(cases: readonly T[]) =>
  (name: string, callback: (row: T) => Promise<void>): void => {
    test.for(cases)(name, (row, context) => recorded(context, () => callback(row), { value: row }))
  }
export const it = recordedIt

/** 准备测试数据时不记录（如 createWorkspace 建的一堆文件），只记一句说明 */
function quietly<T>(summary: string, run: () => Promise<T>): Promise<T> {
  activeRecorder()?.step(summary)
  return mute(run)
}

export class TemporaryRepository {
  static async create(options: RepositoryOptions = {}): Promise<TemporaryRepository> {
    const directory = await mkdtemp(path.join(TEMP_ROOT, 'repo-'))
    const home = path.join(directory, '.home')
    await mkdir(home)
    // 提交者写在全局配置里（GIT_CONFIG_GLOBAL 指向它），不用每个仓库再跑两次 git config
    await writeFile(
      path.join(home, '.gitconfig'),
      '[user]\n\tname = test\n\temail = test@example.com\n',
    )
    const repository = new TemporaryRepository(directory, baseEnvironment(home))
    recording.getStore()?.addDir(directory)
    const recorder = activeRecorder()
    const notes = [
      options.git === false && '只有目录，不是 git 仓库',
      options.initialCommit === false && '没有初始提交',
      options.tools && `工具：${options.tools.length > 0 ? options.tools.join('、') : '无'}`,
      options.packageJson && `package.json：${JSON.stringify(options.packageJson)}`,
    ].filter(Boolean)
    recorder?.step(`# 新建仓库${notes.length > 0 ? `（${notes.join('；')}）` : ''}`)
    if (options.config) recorder?.step(`lefthook.yml：\n${preview(options.config, Infinity)}`)

    if (options.git !== false) await mute(() => repository.init(options))
    return repository
  }

  private readonly env: NodeJS.ProcessEnv
  readonly dir: string

  private constructor(directory: string, environment: NodeJS.ProcessEnv) {
    this.dir = directory
    this.env = environment
  }

  private async init(options: RepositoryOptions): Promise<void> {
    await this.mustRun('git', ['init', '-q', '-b', 'main'])

    await this.write('.gitignore', 'node_modules\n.home\n')
    await this.write(
      'package.json',
      `${JSON.stringify(options.packageJson ?? { name: 'consumer' }, undefined, 2)}\n`,
    )
    await this.write('lefthook.yml', options.config ?? DEFAULT_CONFIG)
    await this.linkPackage(options.tools ?? ALL_TOOLS)

    await this.mustRun(LEFTHOOK_BIN, ['install'])
    if (options.initialCommit === false) return
    // 初始提交不走 hooks：lefthook.yml 等文件本身会被 risky-paths 标记
    await this.mustRun('git', ['add', '-A'])
    await this.mustRun('git', ['commit', '-q', '-m', 'chore: init'], NO_HOOKS)
  }

  private async linkPackage(tools: Tool[]): Promise<void> {
    const modules = path.join(this.dir, 'node_modules')
    await mkdir(path.join(modules, '@ruleo'), { recursive: true })
    await symlink(PKG_DIR, path.join(modules, '@ruleo/lefthook-config'))
    await mkdir(path.join(modules, '.bin'))
    await Promise.all(
      tools.map((tool) =>
        writeFile(
          path.join(modules, '.bin', tool),
          `#!/bin/sh\nexec "${path.join(BIN_DIR, tool)}" "$@"\n`,
          { mode: 0o755 },
        ),
      ),
    )
    // turbo 找不到本地安装的 turbo 包时会打印带版本号的警告（快照随 turbo 升级而变）
    if (tools.includes('turbo')) {
      await symlink(path.join(PKG_DIR, 'node_modules/turbo'), path.join(modules, 'turbo'))
    }
  }

  private async mustRun(
    command: string,
    cliArguments: string[],
    environment: NodeJS.ProcessEnv = {},
  ): Promise<Result> {
    const result = await mute(() => this.run(command, cliArguments, environment))
    if (result.status !== 0)
      throw new Error(`${command} ${cliArguments.join(' ')} 失败：\n${result.output}`)
    return result
  }

  private async record(
    label: string,
    environment: NodeJS.ProcessEnv,
    pending: Promise<Result>,
  ): Promise<Result> {
    const entry = activeRecorder()?.step(`$ ${label}${describeEnvironment(environment)}`)
    const result = await pending
    // 跳过 hooks 的提交只是准备数据，成功时不记输出
    if (entry && !(environment.LEFTHOOK === '0' && result.status === 0)) appendResult(entry, result)
    return result
  }

  /** 提交已暂存的改动；返回 hooks 的执行结果 */
  commit(message: string, environment: NodeJS.ProcessEnv = {}): Promise<Result> {
    return this.run('git', ['commit', '-m', message], environment)
  }

  /** 提交数（用来断言提交是否被拦下） */
  async commitCount(): Promise<number> {
    const result = await this.mustRun('git', ['rev-list', '--count', 'HEAD'])
    return Number(result.output.trim())
  }

  /** 最近一次提交里某个文件的内容 */
  async committed(file: string): Promise<string> {
    const result = await this.mustRun('git', ['show', `HEAD:${file}`])
    return result.raw
  }

  git(...cliArguments: string[]): Promise<Result> {
    return this.run('git', cliArguments)
  }

  /** 新增一个文件并提交，不走 hooks（准备提交记录时用） */
  async addCommit(name: string): Promise<void> {
    await this.write(`${name}.txt`, `${name}\n`)
    await this.stage(`${name}.txt`)
    await this.mustRun('git', ['commit', '-q', '-m', `feat: ${name}`], NO_HOOKS)
  }

  /** 执行一定要成功的 git 命令，不走 hooks（准备提交记录、分支时用） */
  async prepareGit(...cliArguments: string[]): Promise<void> {
    activeRecorder()?.step(`$ git ${cliArguments.join(' ')}（跳过 hooks）`)
    await this.mustRun('git', cliArguments, NO_HOOKS)
  }

  lefthook(...cliArguments: string[]): Promise<Result> {
    return this.run(LEFTHOOK_BIN, cliArguments)
  }

  read(file: string): Promise<string> {
    return readFile(path.join(this.dir, file), 'utf8')
  }

  run(
    command: string,
    cliArguments: string[],
    environment: NodeJS.ProcessEnv = {},
  ): Promise<Result> {
    const pending = exec(command, cliArguments, {
      cwd: this.dir,
      env: { ...this.env, ...environment },
    })
    const label = [
      path.basename(command),
      ...cliArguments.map((argument) => (argument.includes(' ') ? `'${argument}'` : argument)),
    ]
    return this.record(label.join(' '), environment, pending)
  }

  /** 直接运行 scripts/ 下的脚本（不经过 lefthook） */
  script(
    name: string,
    cliArguments: string[],
    environment: NodeJS.ProcessEnv = {},
  ): Promise<Result> {
    return this.run(
      'sh',
      [path.join(PKG_DIR, 'src/scripts', `${name}.sh`), ...cliArguments],
      environment,
    )
  }

  async stage(...files: string[]): Promise<void> {
    await mute(() => this.mustRun('git', ['add', '-f', '--', ...files]))
    activeRecorder()?.step(`$ git add ${files.join(' ')}`)
  }

  async write(file: string, content: string): Promise<void> {
    activeRecorder()?.step(`写入 ${file}：\n${preview(content)}`)
    const target = path.join(this.dir, file)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, content)
  }
}

/** 本机 pnpm 的版本：写进 packageManager（turbo 要求有这个字段），与本机一致才不会触发 pnpm 自动下载别的版本 */
const cache: { pnpmVersion?: Promise<string> } = {}

async function readPnpmVersion(): Promise<string> {
  const result = await exec('pnpm', ['--version'], { cwd: TEMP_ROOT, env: process.env })
  return result.output.trim()
}

/** 本机 pnpm 的版本，每个测试文件只查一次（每次启动 pnpm 约 0.1 秒） */
function localPnpmVersion(): Promise<string> {
  cache.pnpmVersion ??= readPnpmVersion()
  return cache.pnpmVersion
}

/** createWorkspace 的 pnpm-lock.yaml：a、c 没有依赖，b 依赖 a */
const WORKSPACE_LOCKFILE = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false

importers:

  .: {}

  packages/a: {}

  packages/b:
    dependencies:
      a:
        specifier: workspace:*
        version: link:../a

  packages/c: {}
`

/**
 * typecheck 用的 pnpm monorepo：b 依赖 a，c 与两者无关。
 * 每个包的 typecheck 脚本把包名追加到根目录的 typecheck.log（断言检查了哪些包），包里出现 TYPE_ERROR 时失败（模拟类型错误）。
 * 已提交，未暂存任何改动
 */
export function createWorkspace(options: {
  /** 加 turbo.json（走 turbo），否则走 pnpm -r */
  turbo: boolean
  /** 哪些包有 typecheck 脚本，默认全部 */
  withScript?: string[]
  /** 替换某个包的 typecheck 脚本（仍会先记录包名） */
  scripts?: Partial<Record<string, string>>
  /**
   * 根目录本身是应用：用 workspace:* 依赖这些子包，有自己的 typecheck 脚本（记录 consumer，src/ 里出现 TYPE_ERROR 时失败）。
   * 模板生成的项目就是这样：根目录是 Vue 应用，packages/ 下是它用的本地包
   */
  rootDependencies?: string[]
  /** rootDependencies 写在哪个字段，默认 dependencies；devDependencies 模拟只依赖本地配置包的工具型根目录 */
  rootDependencyField?: 'dependencies' | 'devDependencies'
  /** 在 turbo.json 里声明 //#typecheck：根目录的 typecheck 也归 turbo 管 */
  rootTask?: boolean
}): Promise<TemporaryRepository> {
  const scripts = [
    options.rootDependencies &&
      `，根目录的 ${options.rootDependencyField ?? 'dependencies'} 依赖 ${options.rootDependencies.join('、')}`,
    options.rootTask && '，turbo.json 声明了 //#typecheck',
    options.withScript && `，有 typecheck 脚本的包：${options.withScript.join('、') || '无'}`,
    ...Object.entries(options.scripts ?? {}).map(
      ([name, script = '']) => `，${name} 的 typecheck：${script}`,
    ),
  ].join('')
  return quietly(
    `# 新建 pnpm monorepo（${options.turbo ? 'turbo' : 'pnpm -r'}）：a、b、c，b 依赖 a${scripts}，已提交`,
    () => buildWorkspace(options),
  )
}

async function buildWorkspace(
  options: Parameters<typeof createWorkspace>[0],
): Promise<TemporaryRepository> {
  const rootApp = options.rootDependencies && {
    [options.rootDependencyField ?? 'dependencies']: Object.fromEntries(
      options.rootDependencies.map((name) => [name, 'workspace:*']),
    ),
    scripts: { typecheck: 'echo $npm_package_name >> typecheck.log && ! grep -rq TYPE_ERROR src' },
  }
  const repository = await TemporaryRepository.create({
    packageJson: {
      name: 'consumer',
      packageManager: `pnpm@${await localPnpmVersion()}`,
      ...rootApp,
    },
  })
  await repository.write('.gitignore', 'node_modules\n.home\n.turbo\ntypecheck.log\n')
  if (rootApp) await repository.write('src/main.ts', 'export const main = 1\n')
  await repository.write('pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n")
  // 与下面的包对应的 lockfile（pnpm install --lockfile-only 生成）。没有它 turbo 会打印一段按终端宽度折行的警告，
  // 里面还带着临时目录的完整路径，快照就随机器和终端宽度而变
  await repository.write('pnpm-lock.yaml', WORKSPACE_LOCKFILE)
  if (options.turbo) {
    const turbo = {
      tasks: {
        typecheck: { dependsOn: ['^typecheck'] },
        ...(options.rootTask && { '//#typecheck': {} }),
      },
    }
    await repository.write('turbo.json', `${JSON.stringify(turbo, undefined, 2)}\n`)
  }
  const dependencyGraph: Record<string, Record<string, string>> = {
    a: {},
    b: { a: 'workspace:*' },
    c: {},
  }
  for (const [name, dependencies] of Object.entries(dependencyGraph)) {
    const scripts = (options.withScript ?? Object.keys(dependencyGraph)).includes(name)
      ? {
          typecheck: `echo $npm_package_name >> ../../typecheck.log && ${options.scripts?.[name] ?? '! grep -rq TYPE_ERROR src'}`,
        }
      : {}
    await repository.write(
      `packages/${name}/package.json`,
      `${JSON.stringify({ dependencies, name, scripts }, undefined, 2)}\n`,
    )
    await repository.write(`packages/${name}/src/index.ts`, `export const ${name} = 1\n`)
  }
  await repository.stage('.')
  await repository.commit('chore: workspace', NO_HOOKS)
  return repository
}

/** createWorkspace 的仓库里被检查过的包（按名字排序） */
export async function checkedPackages(repository: TemporaryRepository): Promise<string[]> {
  let log = ''
  try {
    log = await repository.read('typecheck.log')
  } catch {
    // 没有包被检查过时不存在
  }
  return [...new Set(log.split('\n').filter(Boolean))].toSorted((a, b) => a.localeCompare(b))
}

/**
 * 错误输出的第一个非空行（原始内容，含颜色码）。
 * VS Code 的 Git 扩展提交失败时，弹窗里只显示这一行
 */
export function firstLine(result: Result): string {
  return result.raw.split('\n').find((line) => line.trim() !== '') ?? ''
}

/** 只关心退出码时用：`expect(await statusOf(repo.script(...))).toBe(0)` */
export async function statusOf(pending: Promise<Result>): Promise<number> {
  const result = await pending
  return result.status
}

/** 只关心输出时用 */
export async function outputOf(pending: Promise<Result>): Promise<string> {
  const result = await pending
  return result.output
}

/** lefthook 合并后的配置（`lefthook dump --format json`） */
interface DumpedJob {
  fail_text?: string
  name: string
  run: string
  tags?: string[]
}
interface DumpedHook {
  jobs?: DumpedJob[]
  piped?: boolean
}
/** 只关心 hook；顶层的 extends 等其他键也在这里 */
export type Dump = Partial<Record<string, DumpedHook>>

export async function dump(repository: TemporaryRepository): Promise<Dump> {
  const result = await repository.lefthook('dump', '--format', 'json')
  if (result.status !== 0) throw new Error(result.output)
  return JSON.parse(result.output) as Dump
}

export function jobNames(config: Dump, hook: string): string[] {
  return (config[hook]?.jobs ?? []).map((job) => job.name)
}
