#!/usr/bin/env node
/**
 * ruleo 的入口：先决定这次由哪一份 ruleo 执行（launch.ts），再交给它。
 *
 * - 全局安装的 ruleo 在装了 ruleo 的项目里：在同一个进程里 import 项目里那一份的入口，这里后面的都不再执行。
 *   它有自己的进程外壳（信号、编译缓存都是它注册），所以这里在交出去之前什么都不注册
 * - 否则加载进程外壳（shell.ts），由它开编译缓存、加载内核
 *
 * 这里不能静态 import 内核和进程外壳：编译缓存要在加载内核之前打开，交出去时进程外壳一样都不能注册。
 *
 *   pnpm ruleo <命令> [参数] [--json] [--patch] [--debug]
 */

import { pathToFileURL } from 'node:url'

import { isEnabled, commandFor, decideLaunch, DELEGATED_FROM, describeLaunch } from './launch.ts'

const entry = import.meta.filename
const argv = process.argv.slice(2)
const cwd = currentDirectory()
const isDebug = argv.includes('--debug') || isEnabled(process.env.RULEO_DEBUG)

const input = {
  argv,
  env: process.env,
  delegatedFrom: Reflect.get(globalThis, DELEGATED_FROM) as unknown,
  cwd,
  entry,
}
const launch = decideLaunch(input)
if (isDebug) process.stderr.write(describeLaunch(launch))

if (launch.delegate) {
  Reflect.set(globalThis, DELEGATED_FROM, launch.current.directory)
  await import(pathToFileURL(launch.target.entry).href)
} else {
  const { start } = await import('./shell.ts')
  // 当前目录已经被删除时给空字符串，由内核报成一句能看懂的话
  await start({
    entry,
    argv,
    cwd: cwd ?? '',
    isDebug,
    command: commandFor(input, launch.current),
  })
}

/** 当前目录已经被删除时 Node 会抛错：不交 */
function currentDirectory(): string | undefined {
  try {
    return process.cwd()
  } catch {
    return undefined
  }
}
