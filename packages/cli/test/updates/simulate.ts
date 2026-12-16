/**
 * 手动试一遍更新：在本机的假 registry 上「发布」1.2.0 并全局安装，再「发布」带更新日志的 1.3.0，
 * 然后打开一个 shell，里面的 ruleo 就是 1.2.0。家目录和全局目录都是临时的，退出 shell 就删掉。
 *
 *   pnpm --filter @ruleo/cli simulate-update
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { rmSync, mkdtempSync, realpathSync } from 'node:fs'

import { startRegistry } from './release.ts'
import { humanEnvironment } from '../terminal.ts'

const CHANGELOG = `# @ruleo/cli

## 1.3.0

### 新功能

- 新增 ruleo self-update：更新 ruleo 自己，更新后显示更新日志
- 有新版本时在命令结果后面提示

## 1.2.1

### 修复

- check --changed 不再漏掉未跟踪的文件

## 1.2.0

- 第一个版本
`

const GUIDE = `
现在装的是 1.2.0，1.3.0 刚刚发布。依次运行：

  ruleo info           第一次运行：在后台查最新版本，这次没有提示
  ruleo info           隔一两秒再运行：结果后面提示有新版本
  ruleo self-update    更新，完成后显示 1.2.1 和 1.3.0 的更新日志

也可以不用 self-update，运行 pnpm add -g @ruleo/cli 更新，下一条 ruleo 命令会显示更新日志。
想再提示一次，删掉 ~/.ruleo/update。exit 退出。
`

const prefix = path.join(tmpdir(), 'ruleo-update-')
const directory = realpathSync(mkdtempSync(prefix))
const registry = await startRegistry(directory)

/** 在模拟环境里运行命令，等它结束；异步起进程，假 registry 才能同时响应 */
async function run(command: string, ...parameters: string[]): Promise<void> {
  const child = spawn(command, parameters, {
    cwd: registry.home,
    // agent 里打开时也要像人在用一样，不然没有提示
    env: { ...humanEnvironment(), ...registry.env, PS1: 'ruleo 模拟 $ ' },
    stdio: 'inherit',
  })
  await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
}

// Ctrl+C 交给里面的 shell，不然这里先退出，临时目录就没人删了
process.on('SIGINT', () => {})
try {
  registry.publish('1.2.0', CHANGELOG.slice(CHANGELOG.indexOf('## 1.2.0')))
  await run('pnpm', 'add', '--global', `${registry.name}@1.2.0`)
  registry.publish('1.3.0', CHANGELOG)
  process.stdout.write(`${GUIDE}\n`)
  await run('/bin/sh')
} finally {
  registry.close()
  rmSync(directory, { recursive: true, force: true })
}
