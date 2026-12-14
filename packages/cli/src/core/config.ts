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
  checkScripts(config.scripts, `${file} 的 scripts`)
  if (config.packages !== undefined) {
    if (!isPlainObject(config.packages)) {
      throw cliError(
        'CONFIG_INVALID',
        `${file} 的 packages 要写成对象，键是包名：packages: { 'web': { scripts: { dev: { description: '…' } } } }。`,
      )
    }
    for (const [name, settings] of Object.entries(config.packages)) {
      if (!isPlainObject(settings)) {
        throw cliError(
          'CONFIG_INVALID',
          `${file} 的 packages['${name}'] 要写成对象：{ scripts: { dev: { description: '…' } } }。`,
        )
      }
      checkScripts(settings.scripts, `${file} 的 packages['${name}'].scripts`)
    }
  }
  return { config: config as Config, file }
}

/** scripts 的形状：`{ 脚本名: { description?: 字符串 } }` */
function checkScripts(scripts: unknown, where: string): void {
  if (scripts === undefined) return
  if (!isPlainObject(scripts)) {
    throw cliError(
      'CONFIG_INVALID',
      `${where} 要写成对象，键是脚本名：{ dev: { description: '启动开发服务器' } }。`,
    )
  }
  for (const [script, settings] of Object.entries(scripts)) {
    if (
      !isPlainObject(settings) ||
      !['string', 'undefined'].includes(typeof settings.description)
    ) {
      throw cliError(
        'CONFIG_INVALID',
        `${where}['${script}'] 要写成 { description: '…' }，description 是字符串。`,
      )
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
