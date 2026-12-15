/**
 * 从 cwd 往上找最近的 ruleo.config.ts，用 Node 原生的类型擦除加载：
 * 和仓库里其他 TS 配置一样，相对导入要写 `.ts` 后缀、只能用可擦除的语法。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

import type { Config } from '../api/plugin.ts'

import { cliError, errorMessage } from './errors.ts'

const CONFIG_FILE = 'ruleo.config.ts'

/** 从 directory 往上找第一个含有这些文件之一的目录 */
function findUp(directory: string, names: string[]): string | undefined {
  for (let current = path.resolve(directory); ; current = path.dirname(current)) {
    if (names.some((name) => existsSync(path.join(current, name)))) return current
    if (path.dirname(current) === current) return undefined
  }
}

export interface LoadedConfig {
  config: Config
  /** 没有配置文件时是 undefined：只有内置插件 */
  file: string | undefined
}

export async function loadConfig(cwd: string): Promise<LoadedConfig> {
  const directory = findUp(cwd, [CONFIG_FILE])
  if (directory === undefined) return { config: {}, file: undefined }
  const file = path.join(directory, CONFIG_FILE)

  let module: { default?: unknown }
  try {
    module = (await import(pathToFileURL(file).href)) as { default?: unknown }
  } catch (error) {
    throw cliError('CONFIG_LOAD_FAILED', `修正 ${file} 里的错误后重试：${errorMessage(error)}`, {
      cause: error,
    })
  }
  const config = module.default
  if (!isObject(config)) {
    throw cliError(
      'CONFIG_INVALID',
      `${file} 要默认导出配置：export default defineConfig({ plugins: [...] })（defineConfig 从 @ruleo/cli 引入）。`,
    )
  }
  if (config.plugins !== undefined && !Array.isArray(config.plugins)) {
    throw cliError('CONFIG_INVALID', `${file} 的 plugins 要写成数组：plugins: [myPlugin()]。`)
  }
  const plugins: unknown[] = config.plugins ?? []
  for (const [index, plugin] of plugins.entries()) {
    if (!isObject(plugin) || typeof plugin.name !== 'string' || plugin.name === '') {
      throw cliError(
        'CONFIG_INVALID',
        `${file} 的 plugins[${String(index)}] 不是插件：写成调用 definePlugin 返回的函数的结果，如 plugins: [myPlugin()]。`,
      )
    }
  }
  checkScriptInfo(config.scriptInfo, file)
  checkGenerate(config.generate, file)
  return { config: config as Config, file }
}

const GENERATE_KEYS = new Set(['source', 'ref'])

/** generate 的形状：`{ source?: 非空字符串, ref?: 非空字符串 }` */
function checkGenerate(generate: unknown, file: string): void {
  if (generate === undefined) return
  const where = `${file} 的 generate`
  if (!isPlainObject(generate)) {
    throw cliError(
      'CONFIG_INVALID',
      `${where} 要写成对象：{ source: '模板仓库的 git 地址或本地目录', ref: 'main' }。`,
    )
  }
  // 键名写错（src、branch）时会悄悄拉错仓库或版本
  const unknown = Object.keys(generate).find((key) => !GENERATE_KEYS.has(key))
  if (unknown !== undefined) {
    throw cliError(
      'CONFIG_INVALID',
      `把 ${where}.${unknown} 改成 source 或 ref：generate 只认这两个键。`,
    )
  }
  for (const [key, value] of Object.entries(generate)) {
    if (value === undefined) continue
    if (typeof value !== 'string' || value.trim() === '') {
      throw cliError(
        'CONFIG_INVALID',
        `${where}.${key} 要写成非空的字符串：${key === 'source' ? '模板仓库的 git 地址或本地目录' : '分支、tag 或 commit'}。`,
      )
    }
  }
}

const SCRIPT_INFO_KEYS = new Set(['common', 'packages'])

/** scriptInfo 的形状：`{ common?: { 脚本名: 说明 }, packages?: { 包: { 脚本名: 说明 } } }` */
function checkScriptInfo(scriptInfo: unknown, file: string): void {
  if (scriptInfo === undefined) return
  const where = `${file} 的 scriptInfo`
  if (!isPlainObject(scriptInfo)) {
    throw cliError(
      'CONFIG_INVALID',
      `${where} 要写成对象：{ common: { dev: '启动开发服务器' }, packages: { web: { dev: '…' } } }。`,
    )
  }
  // 键名写错（package、Common）时说明会整段不生效，不能悄悄放过
  const unknown = Object.keys(scriptInfo).find((key) => !SCRIPT_INFO_KEYS.has(key))
  if (unknown !== undefined) {
    throw cliError(
      'CONFIG_INVALID',
      `把 ${where}.${unknown} 改成 common 或 packages：scriptInfo 只认这两个键。`,
    )
  }
  checkRecord(scriptInfo.common, `${where}.common`)
  if (scriptInfo.packages === undefined) return
  if (!isPlainObject(scriptInfo.packages)) {
    throw cliError(
      'CONFIG_INVALID',
      `${where}.packages 要写成对象，键是包名：{ web: { dev: '启动 web' } }。`,
    )
  }
  for (const [name, record] of Object.entries(scriptInfo.packages)) {
    checkRecord(record, `${where}.packages['${name}']`)
  }
}

/** `{ 脚本名: 说明 }` */
function checkRecord(record: unknown, where: string): void {
  if (record === undefined) return
  if (!isPlainObject(record)) {
    throw cliError(
      'CONFIG_INVALID',
      `${where} 要写成对象，键是脚本名、值是说明：{ dev: '启动开发服务器' }。`,
    )
  }
  for (const [script, description] of Object.entries(record)) {
    if (typeof description !== 'string') {
      throw cliError('CONFIG_INVALID', `${where}['${script}'] 要写成字符串：脚本的说明。`)
    }
  }
}

/**
 * 仓库根目录：ruleo.config.ts 所在的目录。没有配置文件时取最近的 pnpm-workspace.yaml 所在目录，
 * 再没有取最近的 package.json 所在目录，都没有就是 cwd。
 */
export function findRoot(cwd: string, configFile: string | undefined): string {
  if (configFile !== undefined) return path.dirname(configFile)
  return findUp(cwd, ['pnpm-workspace.yaml']) ?? findUp(cwd, ['package.json']) ?? cwd
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return isObject(value) && !Array.isArray(value)
}
