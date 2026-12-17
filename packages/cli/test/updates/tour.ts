/**
 * 按每种安装方式演示一遍更新：装 1.2.0 → 发布 1.3.0 → 看提示 → 照提示更新 → 看更新日志。
 * 不用交互，从头跑到尾，给人在终端里看。命令都是真的运行，假的只有 registry（release.ts）：
 * 家目录、各包管理器的全局目录都用环境变量指到临时目录，结束时删掉。
 *
 *   pnpm --filter @ruleo/cli simulate-update:tour
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { styleText } from 'node:util'
import { spawn } from 'node:child_process'
import { rmSync, mkdirSync, existsSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'

import { inTerminal, isInstalled, humanEnvironment } from '../terminal.ts'
import { MOCKS, startRegistry, DEMO_CHANGELOG, DEMO_CHANGELOG_1_2_0 } from './release.ts'

const root = realpathSync(mkdtempSync(`${tmpdir()}/ruleo-tour-`))
mkdirSync(path.join(root, 'registry'))
const registry = await startRegistry(path.join(root, 'registry'))
/** 运行命令的目录：不在仓库、也不在假 registry 的目录下（那里有 package.json，corepack、bun 会认它） */
const work = path.join(root, 'work')
mkdirSync(work)

const bold = (text: string): string => styleText('bold', text)
const dim = (text: string): string => styleText('dim', text)

function section(title: string): void {
  process.stdout.write(`\n${styleText(['bold', 'cyan'], `━━━ ${title} ━━━`)}\n`)
}

function note(text: string): void {
  process.stdout.write(`${dim(`# ${text}`)}\n`)
}

interface RunOptions {
  env?: Record<string, string>
  cwd?: string
  /** 放进伪终端里跑，像人在终端里用一样，才有提示。默认 ruleo、npx 开头的才放 */
  pty?: boolean
}

/** 显示命令再运行它；带 `$(` 的交给 sh */
async function run(
  line: string,
  { env: environment = {}, cwd = work, pty }: RunOptions = {},
): Promise<void> {
  process.stdout.write(`${bold(`$ ${line}`)}\n`)
  const argv = line.split(' ')
  const isPty = pty ?? (argv[0] === 'ruleo' || argv[0] === 'npx')
  const command = line.includes('$(') ? ['sh', '-c', line] : isPty ? inTerminal(argv) : argv
  const [file = '', ...parameters] = command
  const child = spawn(file, parameters, {
    cwd,
    env: { ...humanEnvironment(), ...registry.env, ...environment },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
}

/** 运行的 ruleo 实际装在哪：ruleo 按这个路径认是谁装的 */
const WHERE = 'realpath "$(command -v ruleo)"'

const stateDirectory = path.join(registry.home, '.ruleo/update')

/** 不等 24 小时：直接写成「今天查过，最新是 1.3.0，看过的日志到 1.2.0，今天还没提示过」 */
function knowLatest(): void {
  rmSync(stateDirectory, { recursive: true, force: true })
  mkdirSync(stateDirectory, { recursive: true })
  const now = new Date().toISOString()
  writeFileSync(
    path.join(stateDirectory, 'state.json'),
    JSON.stringify({ checkedAt: now, seen: '1.2.0' }),
  )
  writeFileSync(path.join(stateDirectory, 'latest.json'), JSON.stringify({ latest: '1.3.0' }))
}

/**
 * 别的包管理器：装 1.2.0 → 提示给出它的命令 → self-update 不代替运行 → 照着运行 → 下一条命令给出日志。
 * `onRelease` 在发布 1.3.0 时调用（Homebrew 的 formula 要跟着更新）
 */
async function otherManager(
  title: string,
  {
    install,
    update,
    env,
    intro,
    onRelease,
  }: {
    install: string
    update: string
    env: Record<string, string>
    intro?: string
    onRelease?: () => void
  },
): Promise<void> {
  section(title)
  if (intro !== undefined) note(intro)
  await run(install, { env })
  await run(WHERE, { env })
  knowLatest()
  onRelease?.()
  note('发布了 1.3.0，后台已经查到（为了不等 24 小时，直接写了状态文件）')
  await run('ruleo info layers', { env })
  await run('ruleo self-update', { env })
  note('照提示运行')
  await run(update, { env })
  await run('ruleo info layers', { env })
}

/** 用 `command` 装 1.2.0、更新到 1.3.0 */
function target(command: string, version: string): string {
  return `${command} ${registry.name}@${version}`
}

process.on('SIGINT', () => {})
try {
  registry.publish('1.2.0', DEMO_CHANGELOG_1_2_0)
  note(`沙箱：${root}`)
  note('假 registry 上发布了 1.2.0；家目录和各包管理器的全局目录都在沙箱里')

  // pnpm：完整的流程，后台真的去查
  section('pnpm 全局安装')
  const pnpmEnvironment = registry.withPath()
  await run(target('pnpm add --global', '1.2.0'), { env: pnpmEnvironment })
  await run(WHERE, { env: pnpmEnvironment })
  registry.publish('1.3.0', DEMO_CHANGELOG)
  note('发布 1.3.0')
  await run('ruleo info layers', { env: pnpmEnvironment })
  note('第一次运行：结果后面没有提示，后台去查最新版本')
  const latestFile = path.join(stateDirectory, 'latest.json')
  for (let waited = 0; !existsSync(latestFile) && waited < 100; waited += 1) {
    await new Promise((resolve) => {
      setTimeout(resolve, 100)
    })
  }
  await run('ruleo info layers', { env: pnpmEnvironment })
  await run('ruleo self-update', { env: pnpmEnvironment })
  await run('ruleo info layers', { env: pnpmEnvironment })
  note('看过了，不再显示')

  const npmPrefix = path.join(root, 'npm')
  await otherManager('npm 全局安装', {
    install: target('npm install --global', '1.2.0'),
    update: target('npm install --global', '1.3.0'),
    env: { NPM_CONFIG_PREFIX: npmPrefix, ...registry.withPath(path.join(npmPrefix, 'bin')) },
  })

  if (isInstalled('yarn', work)) {
    const yarnPrefix = path.join(root, 'yarn')
    writeFileSync(path.join(registry.home, '.yarnrc'), `prefix "${yarnPrefix}"\n`)
    await otherManager('yarn 1 全局安装', {
      install: target('yarn global add', '1.2.0'),
      update: target('yarn global add', '1.3.0'),
      env: registry.withPath(path.join(yarnPrefix, 'bin')),
    })
  } else note('没有 yarn，跳过')

  if (isInstalled('bun')) {
    const bunInstall = path.join(root, 'bun')
    await otherManager('bun 全局安装', {
      install: target('bun add --global', '1.2.0'),
      update: target('bun add --global', '1.3.0'),
      env: { BUN_INSTALL: bunInstall, ...registry.withPath(path.join(bunInstall, 'bin')) },
    })
  } else note('没有 bun，跳过')

  const brewPrefix = path.join(root, 'homebrew')
  mkdirSync(path.join(brewPrefix, 'formula'), { recursive: true })
  const formula = (version: string): void => {
    writeFileSync(path.join(brewPrefix, 'formula/ruleo'), version)
  }
  formula('1.2.0')
  await otherManager('Homebrew 安装', {
    intro:
      '不往这台机器的 /opt/homebrew 写：用 test/updates/mocks/brew 模拟，照 Homebrew 的做法 npm install 到 Cellar',
    install: 'brew install ruleo',
    update: 'brew upgrade ruleo',
    env: { HOMEBREW_PREFIX: brewPrefix, ...registry.withPath(path.join(brewPrefix, 'bin'), MOCKS) },
    // 和真实的 tap 一样：formula 跟着更新到 1.3.0，brew upgrade 才升得上去
    onRelease: () => {
      formula('1.3.0')
    },
  })

  const voltaHome = path.join(root, 'volta')
  await otherManager('Volta 安装', {
    intro: '这台机器没装 Volta：用 test/updates/mocks/volta 模拟，照 Volta 的目录布局装',
    install: target('volta install', '1.2.0'),
    update: target('volta install', '1.3.0'),
    env: { VOLTA_HOME: voltaHome, ...registry.withPath(path.join(voltaHome, 'bin'), MOCKS) },
  })

  section('npx 临时运行')
  knowLatest()
  await run(`npx --yes ${registry.name}@1.2.0 info layers`)
  note('没有提示：临时运行的下次写上版本就是新的')
  await run(`npx --yes ${registry.name}@1.2.0 self-update`)

  section('装在项目里')
  const project = path.join(work, 'app')
  mkdirSync(project)
  writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'app', private: true }))
  note('在 app 目录里')
  await run(target('pnpm add --save-dev', '1.2.0'), { cwd: project })
  knowLatest()
  await run('pnpm exec ruleo info layers', { cwd: project, pty: true })

  process.stdout.write(`\n${styleText(['bold', 'green'], '演示结束，沙箱已删除。')}\n`)
} finally {
  registry.close()
  rmSync(root, { recursive: true, force: true })
}
