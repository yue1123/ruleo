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
}

/** 包目录下的依赖检查配置（文件名）；没有时是 undefined */
export function findConfigFile(target: WorkspacePackage): string | undefined {
  return CONFIG_FILES.find((name) => existsSync(path.join(target.path, name)))
}

/** 读不出来时抛 `UsageError`：加载失败、不是 defineConfig 生成的、装的共享包太旧 */
export async function describePackage(
  target: WorkspacePackage,
  config: string,
): Promise<ConfigDescription> {
  const file = path.join(target.path, config)
  // 报错里写相对仓库根目录的路径：在根目录运行时可以直接打开
  const shown = target.dir === '.' ? config : `${target.dir}/${config}`
  // JSON 配置不可能是 defineConfig 生成的，不用加载
  if (config.endsWith('.json')) throw notPreset(shown)

  const loaded = await load(file, shown)
  const describe = await loadDescribe(file, target)
  const description = describe?.(loaded)
  // 没装共享包（配置是手写的），或者装了但这份配置不是它的 defineConfig 生成的
  if (description === undefined) throw notPreset(shown)
  if (!isDescription(description)) {
    throw new UsageError(
      `把 @ruleo/cli 和 ${SHARED_PACKAGE} 升到互相匹配的版本：${shown} 的 describeConfig 返回的数据，这个版本的 ruleo 认不出来。`,
      { code: 'INFO_DEPCRUISE_MISMATCH' },
    )
  }
  return description
}

function notPreset(shown: string): UsageError {
  return new UsageError(
    `让 ${shown} 直接导出 ${SHARED_PACKAGE} 的 defineConfig(...) 的返回值：info 从它读分层，手写的配置、展开后重新拼的对象读不出来。`,
    { code: 'INFO_DEPCRUISE_NOT_PRESET' },
  )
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
 * 没装这个包时返回 undefined（配置是手写的）；装了但没有这个导出，是版本太旧。
 */
async function loadDescribe(
  file: string,
  target: WorkspacePackage,
): Promise<((config: unknown) => unknown) | undefined> {
  let entry: string
  try {
    entry = createRequire(file).resolve(SHARED_PACKAGE)
  } catch {
    return undefined
  }
  const module = (await import(pathToFileURL(entry).href)) as { describeConfig?: unknown }
  if (typeof module.describeConfig !== 'function') {
    const where = target.dir === '.' ? '' : `（在 ${target.dir} 里）`
    throw new UsageError(
      `升级 ${SHARED_PACKAGE}${where}：pnpm up ${SHARED_PACKAGE}。装的版本还没有导出 describeConfig，info 读不出分层。`,
      { code: 'INFO_DEPCRUISE_OUTDATED' },
    )
  }
  return module.describeConfig as (config: unknown) => unknown
}

function isDescription(value: unknown): value is ConfigDescription {
  if (!isRecord(value)) return false
  const { framework, sourceDirectory, layers, conventions } = value
  return (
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
