/**
 * 把一份 `defineConfig` 生成的配置讲成数据：用的哪个预设、源码目录、每一层的目录 / 放什么 / 可以引用谁，
 * 以及分层以外的目录约定。给要把项目结构告诉人和 agent 的工具用（`pnpm ruleo info`）。
 *
 * `defineConfig` 的返回值是 dependency-cruiser 的配置，里面看不出 framework 和 sourceDirectory，
 * 所以生成配置时把用到的选项记下来。记在 WeakMap 里，不往配置对象上加字段：dependency-cruiser 会校验配置的形状。
 * 给出的是**生效的**配置，判断依据是配置里现在的规则和预设原样的规则比出来的差别：没有了的是关掉的，
 * 不一样的是改过的（整条替换、`exclude` 加的例外），多出来的是另加的。读不出含义的改动不猜，标出来让读的人去看配置。
 *
 * WeakMap 挂在全局上（用 `Symbol.for` 取同一个），不是模块里的变量：读配置的工具和项目的配置文件可能各自加载了一份本包
 * （解析到的路径不同、测试框架用自己的模块加载器），各用各的 WeakMap 就互相认不出。
 */

import type { IConfiguration, IForbiddenRuleType } from 'dependency-cruiser'

import { isDeepStrictEqual } from 'node:util'

import type { Framework, FrameworkPreset, ConfigDescription, ConventionContext } from './types.ts'

import { FRAMEWORKS } from './frameworks/index.ts'
import { layerRuleName, layerDirectories } from './rules/layers.ts'

/** 生成一份配置时用到的、从配置本身看不出来的东西 */
interface Origin {
  framework: Framework
  /** 已去掉开头的 ./ 和结尾的 / */
  sourceDirectory: string
  httpPackage: string | undefined
  /** 预设原样的规则。和配置里现在的规则一比，就知道哪条关了、哪条改过、哪些是另加的，不用另外记账 */
  builtIn: readonly IForbiddenRuleType[]
}

/** 一条内置规则现在的样子：关了、和预设一样（只改级别也算）、改过（整条替换，或加了 exclude 例外） */
type Status = 'off' | 'preset' | 'customized'

function statusOf(preset: IForbiddenRuleType, current: IForbiddenRuleType | undefined): Status {
  if (current === undefined) return 'off'
  const isSame = isDeepStrictEqual(
    { ...current, severity: undefined },
    { ...preset, severity: undefined },
  )
  return isSame ? 'preset' : 'customized'
}

/** 另加的规则没写名字时，在 `extraRules` 里这样称呼它 */
const UNNAMED = '（没写名字的规则）'

const ORIGINS = Symbol.for('@ruleo/depcruise-config:origins')

/** 所有加载进来的本包共用的那一个 WeakMap，见文件开头 */
function origins(): WeakMap<IConfiguration, Origin> {
  const holder = globalThis as { [ORIGINS]?: WeakMap<IConfiguration, Origin> }
  holder[ORIGINS] ??= new WeakMap()
  return holder[ORIGINS]
}

/** `defineConfig` 返回之前调用 */
export function rememberOrigin(config: IConfiguration, origin: Origin): void {
  origins().set(config, origin)
}

/**
 * 讲出一份配置的分层表和目录约定。`config` 要是 `defineConfig` 的返回值本身：
 * 不是它生成的（手写的配置、展开后重新拼的对象）返回 undefined。
 *
 * ```ts
 * const config = defineConfig({ framework: 'vue' })
 * describeConfig(config)?.layers[2]
 * // { name: 'components', directories: ['src/components'], description: '可复用的组件，数据通过 props 传入',
 * //   canImport: ['composables', 'stores', 'types', 'utils'] }
 * ```
 */
export function describeConfig(config: IConfiguration): ConfigDescription | undefined {
  const origin = origins().get(config)
  if (origin === undefined) return undefined
  const { framework, sourceDirectory, httpPackage, builtIn } = origin
  const preset: FrameworkPreset = FRAMEWORKS[framework]
  const current = config.forbidden ?? []
  const currentByName = new Map(current.map((rule) => [rule.name, rule]))
  const statuses = new Map(
    builtIn.map((rule) => [rule.name, statusOf(rule, currentByName.get(rule.name))]),
  )
  /** 不是这份配置里的内置规则（如没写 httpPackage 时的 http-package-only-in-api）当作关了 */
  const isActive = (name: string): boolean => (statuses.get(name) ?? 'off') !== 'off'
  const layerNames = preset.layers.map((layer) => layer.name)
  const directoriesOf = (names: readonly string[]): string[] =>
    layerDirectories(preset, names).map((directory) => `${sourceDirectory}/${directory}`)

  const layers = preset.layers.map((layer) => {
    const rules = preset.rules
      .filter((rule) => rule.from === layer.name)
      .map((rule) => ({ name: layerRuleName(rule), to: rule.to }))
      .filter((rule) => isActive(rule.name))
    const forbidden = new Set(rules.flatMap((rule) => rule.to))
    const customized = rules
      .map((rule) => rule.name)
      .filter((name) => statuses.get(name) === 'customized')
    return {
      name: layer.name,
      directories: directoriesOf([layer.name]),
      description: layer.description,
      canImport: layerNames.filter((name) => name !== layer.name && !forbidden.has(name)),
      ...(customized.length > 0 && { customized }),
    }
  })

  const context: ConventionContext = {
    sourceDirectory,
    directories: (names) => directoriesOf(names).map((directory) => `${directory}/`),
    httpPackage,
  }
  const conventions = (preset.conventions?.(context) ?? [])
    .map((convention) => ({
      paths: [...convention.paths],
      description: convention.description,
      rules: convention.rules.filter((name) => isActive(name)),
    }))
    .filter((convention) => convention.rules.length > 0)

  // 配置里不是内置规则的那些。没写名字的规则关不掉（rules 按名字找），一定在
  const extraRules = current
    .filter((rule) => !statuses.has(rule.name))
    .map((rule) => rule.name ?? UNNAMED)

  return {
    framework,
    sourceDirectory,
    layers,
    conventions,
    ...(extraRules.length > 0 && { extraRules }),
  }
}
