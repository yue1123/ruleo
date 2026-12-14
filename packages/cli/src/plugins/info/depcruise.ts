/**
 * 读一个包的依赖检查配置，讲成分层表和目录约定。CLI 自己不依赖 @ruleo/depcruise-config：
 *
 *   1. 加载包目录下的 `.dependency-cruiser.*`（项目自己的文件，由 Node 原生的类型擦除加载）
 *   2. 从这个配置文件的位置解析出项目里装的 @ruleo/depcruise-config，调用它导出的 `describeConfig`
 *
 * 这样给出的是项目实际生效的配置（改了 sourceDirectory、关了某条规则都算数），内容也和项目里装的那个版本一致。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

import type { WorkspacePackage } from '../../index.ts'

import { UsageError } from '../../index.ts'

const SHARED_PACKAGE = '@ruleo/depcruise-config'

/** dependency-cruiser 自己会找的文件名，加上本仓库约定的 `.ts`（排在前面的优先） */
const CONFIG_FILES = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs', 'json'].map(
  (extension) => `.dependency-cruiser.${extension}`,
)

/** `describeConfig` 的返回值里用到的部分：形状以 @ruleo/depcruise-config 的 `ConfigDescription` 为准 */
export interface ConfigDescription {
  framework: string
  sourceDirectory: string
  layers: {
    name: string
    directories: string[]
    description: string
    canImport: string[]
    customized?: string[]
  }[]
  conventions: { paths: string[]; description: string; rules: string[] }[]
  extraRules?: string[]
}

/** depcruise 命令里 `--config` / `-c` 后面的路径（可以带引号，可以写成 `--config=`） */
const CONFIG_OPTION = /\bdepcruise\b.*?\s(?:--config|-c)(?:=|\s+)(?:"([^"]+)"|'([^']+)'|(\S+))/u

/**
 * 包的依赖检查配置，相对包目录；没有时是 undefined。
 * 先找包目录下默认的文件名；没有的话看脚本里 depcruise 的 `--config` 指到哪（配置可以放在别的目录、叫别的名字）。
 */
export function findConfigFile(target: WorkspacePackage): string | undefined {
  const byName = CONFIG_FILES.find((name) => existsSync(path.join(target.path, name)))
  if (byName !== undefined) return byName
  for (const command of Object.values(target.scripts)) {
    const [, double, single, bare] = CONFIG_OPTION.exec(command) ?? []
    const written = double ?? single ?? bare
    if (written === undefined) continue
    const file = path.resolve(target.path, written)
    if (existsSync(file)) return path.relative(target.path, file).split(path.sep).join('/')
  }
  return undefined
}

/**
 * 读得出来给分层表；配置不是共享包的 defineConfig 生成的（手写的、JSON、没装共享包）给 undefined，这不算错：
 * 手写的配置是合法的用法。加载失败、共享包太旧或装坏了才抛 `UsageError`
 */
export async function describePackage(
  target: WorkspacePackage,
  config: string,
): Promise<ConfigDescription | undefined> {
  const file = path.resolve(target.path, config)
  // 报错里写相对仓库根目录的路径：在根目录运行时可以直接打开
  const shown = path.posix.join(target.dir, config)
  // JSON 配置不可能是 defineConfig 生成的，不用加载
  if (config.endsWith('.json')) return undefined

  const loaded = await load(file, shown)
  const describe = await loadDescribe(file, target)
  const description = describe?.(loaded)
  // 没装共享包（配置是手写的），或者装了但这份配置不是它的 defineConfig 生成的
  if (description === undefined) return undefined
  if (!isDescription(description)) {
    throw new UsageError(
      `把 @ruleo/cli 和 ${SHARED_PACKAGE} 升到互相匹配的版本：${shown} 的 describeConfig 返回的数据，这个版本的 ruleo 认不出来。`,
      { code: 'INFO_DEPCRUISE_MISMATCH' },
    )
  }
  return description
}

async function load(file: string, shown: string): Promise<unknown> {
  try {
    const module = (await import(pathToFileURL(file).href)) as { default?: unknown }
    return module.default
  } catch (error) {
    throw new UsageError(
      `修正 ${shown} 里的错误后重试：info 要加载它来读分层。\n${error instanceof Error ? error.message : String(error)}`,
      { cause: error, code: 'INFO_DEPCRUISE_CONFIG_FAILED' },
    )
  }
}

/**
 * 项目里装的 @ruleo/depcruise-config 导出的 `describeConfig`。从配置文件的位置解析，拿到的就是配置文件引用的那一份。
 * 没装这个包时返回 undefined（配置是手写的）；装了但没有这个导出，是版本太旧；装了但加载不了，是装坏了。
 */
async function loadDescribe(
  file: string,
  target: WorkspacePackage,
): Promise<((config: unknown) => unknown) | undefined> {
  const where = target.dir === '.' ? '' : `（在 ${target.dir} 里）`
  // 装了但加载不了（安装被中断、缺依赖、exports 对不上）：不是配置的问题，重新安装
  const broken = (error: unknown): UsageError =>
    new UsageError(
      `重新安装依赖：pnpm install。${target.dir === '.' ? '项目里' : `${target.dir} 里`}装的 ${SHARED_PACKAGE} 加载不了，info 读不出分层。\n${error instanceof Error ? error.message : String(error)}`,
      { cause: error, code: 'INFO_DEPCRUISE_BROKEN' },
    )
  let entry: string
  try {
    entry = createRequire(file).resolve(SHARED_PACKAGE)
  } catch (error) {
    // 只有「找不到这个包」算没装；别的解析错误（exports 对不上等）是装坏了
    if (isRecord(error) && error.code === 'MODULE_NOT_FOUND') return undefined
    throw broken(error)
  }
  let module: { describeConfig?: unknown }
  try {
    module = (await import(pathToFileURL(entry).href)) as { describeConfig?: unknown }
  } catch (error) {
    throw broken(error)
  }
  if (typeof module.describeConfig !== 'function') {
    throw new UsageError(
      `升级 ${SHARED_PACKAGE}${where}：pnpm up ${SHARED_PACKAGE}。装的版本还没有导出 describeConfig，info 读不出分层。`,
      { code: 'INFO_DEPCRUISE_OUTDATED' },
    )
  }
  return module.describeConfig as (config: unknown) => unknown
}

function isDescription(value: unknown): value is ConfigDescription {
  if (!isRecord(value)) return false
  const { framework, sourceDirectory, layers, conventions, extraRules } = value
  return (
    (extraRules === undefined || isStrings(extraRules)) &&
    typeof framework === 'string' &&
    typeof sourceDirectory === 'string' &&
    Array.isArray(layers) &&
    layers.every(
      (layer) =>
        isRecord(layer) &&
        typeof layer.name === 'string' &&
        typeof layer.description === 'string' &&
        isStrings(layer.directories) &&
        isStrings(layer.canImport) &&
        (layer.customized === undefined || isStrings(layer.customized)),
    ) &&
    Array.isArray(conventions) &&
    conventions.every(
      (convention) =>
        isRecord(convention) &&
        typeof convention.description === 'string' &&
        isStrings(convention.paths) &&
        isStrings(convention.rules),
    )
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}
