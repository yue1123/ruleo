/**
 * oxlint 分工相关：查找使用方的 .oxlintrc.json、oxlint 规则名到 ESLint 规则名的换算，
 * 以及压掉 oxlint 规则的 eslint-disable 注释在 ESLint 一侧的处理。
 */

import type { Linter, ESLint } from 'eslint'

import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import type { Config } from './types.ts'

import { GLOB_VUE, GLOB_SOURCES } from './globs.ts'
import { tseslint, Minimatch, pluginReactHooks } from './modules.ts'

/**
 * 本包随包发布的 oxlint 配置（手写），路径相对本包自身，安装到任何项目里都存在。
 * 使用方在项目根目录的 .oxlintrc.json 里 extends 它。
 */
export const OXLINT_CONFIG_PATH = fileURLToPath(new URL('../oxlintrc.json', import.meta.url))

const OXLINT_CONFIG_NAME = '.oxlintrc.json'

/**
 * 从 `directory` 开始逐级向上查找 .oxlintrc.json，返回最近的一个；找不到时返回 undefined。
 * 与 oxlint 自己找配置的方式一致：在子目录里运行 oxlint 时，用的也是最近的上级配置。
 */
export function findOxlintConfig(directory: string): string | undefined {
  let current = path.resolve(directory)
  for (;;) {
    const file = path.join(current, OXLINT_CONFIG_NAME)
    if (existsSync(file)) return file
    const parent = path.dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

/**
 * 确定 ESLint 要对照的 oxlint 配置：显式传入的路径优先，否则从 `tsconfigRootDir` 向上查找。
 * ESLint 必须读 oxlint 实际使用的那份配置（使用方的，可能在包的规则上增删过），
 * 才能准确关闭 oxlint 已经在执行的规则。
 */
export function resolveOxlintConfig(option: string | true, tsconfigRootDir: string): string {
  if (typeof option === 'string') return path.resolve(tsconfigRootDir, option)
  const found = findOxlintConfig(tsconfigRootDir)
  if (found) return found
  throw new Error(
    `@ruleo/eslint-config：从 ${tsconfigRootDir} 向上没有找到 ${OXLINT_CONFIG_NAME}。` +
      `在项目根目录创建它并 extends 本包的配置：{ "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"] }；` +
      `不使用 oxlint 时传 oxlint: false。`,
  )
}

/**
 * 让 ESLint 和 oxlint 从同一个目录匹配 oxlint 配置里的 glob。
 *
 * oxlint 相对配置文件所在目录解析 `overrides` 的 `files` 和 `ignorePatterns`，
 * eslint-plugin-oxlint 原样搬进 ESLint 配置后，ESLint 却相对 eslint.config 所在目录解析。
 * 配置文件在上层目录时（monorepo 根目录的 .oxlintrc.json），`apps/web/src/legacy/**` 这样的 glob
 * 在 oxlint 里命中、在 ESLint 里不命中，规则就会两边都执行，或者两边都不执行。
 *
 * 配置文件在 `tsconfigRootDir` 或它的上层目录时，给这些配置写上 `basePath`，ESLint 也从配置文件所在目录匹配。
 * 显式传入的路径不在上层时（ESLint 的 `basePath` 之外的文件不受配置约束），只接受 `**` 开头的 glob：
 * 它们从哪个目录匹配，命中的文件都一样。
 * @param oxlintConfigs eslint-plugin-oxlint 从 `oxlintConfigPath` 生成的配置
 */
export function anchorOxlintGlobs(
  oxlintConfigs: Config[],
  oxlintConfigPath: string,
  tsconfigRootDir: string,
): Config[] {
  const basePath = path.dirname(oxlintConfigPath)
  const fromBase = path.relative(basePath, path.resolve(tsconfigRootDir))
  const isAncestor = !fromBase.startsWith('..') && !path.isAbsolute(fromBase)
  if (isAncestor) return oxlintConfigs.map((config) => ({ ...config, basePath }))

  const globs = oxlintConfigs.flatMap((config) => [
    ...(config.files ?? []).flat(),
    ...(config.ignores ?? []),
  ])
  const relativeGlob = globs.find(
    (glob) => typeof glob === 'string' && !/^!?\*\*(?:\/|$)/.test(glob),
  )
  if (typeof relativeGlob !== 'string') return oxlintConfigs
  throw new Error(
    `@ruleo/eslint-config：把 ${oxlintConfigPath}（及它 extends 的配置）里 overrides 的 files 和 ignorePatterns 中的「${relativeGlob}」改成以 **/ 开头的写法，` +
      `或把这份配置放到 ${tsconfigRootDir} 或它的上层目录。\n` +
      `oxlint 相对配置文件所在目录匹配这些 glob，ESLint 只能从 ${tsconfigRootDir} 或它的上层目录匹配，` +
      `两边命中的文件不同，同一条规则会两边都执行或都不执行。`,
  )
}

/** oxlint 把 react-hooks 的规则放在 `react` 插件下（如 `react/rules-of-hooks`） */
const REACT_HOOKS_RULES = new Set(Object.keys(pluginReactHooks.rules))

/**
 * typescript-eslint 的"扩展规则"（与核心规则同名，如 `@typescript-eslint/no-unused-vars`）。
 * oxlint 的核心规则本身支持 TS 语法，一条 `no-unused-vars` 同时对应 ESLint 中的两个规则名。
 */
// tseslint.plugin 的类型声明里没有 rules 字段，运行时是有的
const TS_EXTENSION_RULES = new Set(Object.keys((tseslint.plugin as ESLint.Plugin).rules ?? {}))

/**
 * oxlint 规则名 → 它在 ESLint 中对应的规则名（可能不止一个）：
 * - `typescript/no-explicit-any` → `@typescript-eslint/no-explicit-any`
 * - `react/rules-of-hooks`       → `react-hooks/rules-of-hooks`
 * - `no-unused-vars`             → `no-unused-vars` + `@typescript-eslint/no-unused-vars`
 */
export function toEslintRuleNames(name: string): string[] {
  const index = name.indexOf('/')
  const prefix = index === -1 ? 'eslint' : name.slice(0, index)
  const rule = index === -1 ? name : name.slice(index + 1)

  if (prefix === 'eslint') {
    return TS_EXTENSION_RULES.has(rule) ? [rule, `@typescript-eslint/${rule}`] : [rule]
  }
  if (prefix === 'typescript') return [`@typescript-eslint/${rule}`]
  if (prefix === 'react' && REACT_HOOKS_RULES.has(rule)) return [`react-hooks/${rule}`]
  return [name]
}

/**
 * oxlint 的 react 规则 → @eslint-react 里查同一个问题的规则。两边名字和实现都不同，`toEslintRuleNames` 换算不出来，
 * eslint-plugin-oxlint 也不知道它们重复，所以在这里登记，oxlint 执行前者时由 `equivalentRulesOff` 在 ESLint 里关掉后者。
 *
 * 逐条在同一份代码上真实运行两个工具核对过：报的是同一处问题。级别以 oxlint 为准（correctness 都是 error）。
 * 差别只有一处：oxlint 的 `no-render-return-value` 只认 `ReactDOM.render(...)`，不认具名导入的 `render(...)`；
 * 后者仍然会被 @eslint-react 的 `dom-no-render`（React 19 删除了 render）报出来。
 *
 * 值是空数组：核对过，@eslint-react 没有对应的规则。oxlint 执行的每条 react 规则都要在这里登记，
 * 升级 oxlint 多出新规则时 coverage.test.ts 会列出来，核对后补上。
 */
export const ESLINT_REACT_EQUIVALENTS: Readonly<Record<string, readonly string[]>> = {
  'react/forward-ref-uses-ref': [],
  'react/jsx-key': ['@eslint-react/no-missing-key'],
  'react/jsx-no-duplicate-props': [],
  'react/jsx-no-undef': [],
  'react/jsx-props-no-spread-multi': [],
  'react/no-children-prop': ['@eslint-react/jsx-no-children-prop'],
  'react/no-danger-with-children': ['@eslint-react/dom-no-dangerously-set-innerhtml-with-children'],
  'react/no-did-mount-set-state': ['@eslint-react/no-set-state-in-component-did-mount'],
  'react/no-did-update-set-state': ['@eslint-react/no-set-state-in-component-did-update'],
  'react/no-direct-mutation-state': ['@eslint-react/no-direct-mutation-state'],
  'react/no-find-dom-node': ['@eslint-react/dom-no-find-dom-node'],
  'react/no-is-mounted': [],
  'react/no-render-return-value': ['@eslint-react/dom-no-render-return-value'],
  'react/no-string-refs': [],
  'react/no-this-in-sfc': [],
  // 只查 UNSAFE_ 开头的生命周期（没开 checkAliases），对应 @eslint-react 的三条 no-unsafe-*
  'react/no-unsafe': [
    '@eslint-react/no-unsafe-component-will-mount',
    '@eslint-react/no-unsafe-component-will-receive-props',
    '@eslint-react/no-unsafe-component-will-update',
  ],
  'react/no-will-update-set-state': ['@eslint-react/no-set-state-in-component-will-update'],
  'react/void-dom-elements-no-children': ['@eslint-react/dom-no-void-elements-with-children'],
}

/**
 * 对 eslint-plugin-oxlint 生成的每段配置，把其中 oxlint 执行的规则在 @eslint-react 里的对应规则也关掉（见 ESLINT_REACT_EQUIVALENTS）。
 * 跟着使用方的 .oxlintrc.json 走：在 oxlint 里关掉某条 react 规则，ESLint 就继续执行对应的 @eslint-react 规则；
 * 不用 oxlint 时（`oxlint: false`）这些规则也都由 ESLint 执行。
 *
 * 单独成段、不并进原来的配置：oxlintDirectives 只把原来那些规则当作 oxlint 执行的，
 * 点名这些 @eslint-react 规则的 eslint-disable 注释照常检查是否用上。
 */
export function equivalentRulesOff(oxlintConfigs: Config[]): Config[] {
  return oxlintConfigs.flatMap((config) => {
    const equivalents = Object.keys(config.rules ?? {}).flatMap(
      (rule) => ESLINT_REACT_EQUIVALENTS[rule] ?? [],
    )
    if (equivalents.length === 0) return []
    const { name, files, basePath } = config
    return {
      name: `ruleo/oxlint/equivalents${name ? `/${name}` : ''}`,
      ...(files && { files }),
      ...(basePath && { basePath }),
      rules: Object.fromEntries(equivalents.map((rule) => [rule, 'off'])),
    }
  })
}

/** ESLint 报告未使用的 eslint-disable 注释时的文字，括号里是点名的规则：`'a'`、`'a' or 'b'`、`'a', 'b', or 'c'` */
const UNUSED_DISABLE_DIRECTIVE =
  /^Unused eslint-disable directive \(no problems were reported from (?<rules>.+)\)\.$/

/**
 * 压掉 oxlint 规则的 eslint-disable 注释，在 ESLint 里不报「未使用」。
 *
 * oxlint 认 `eslint-disable` 注释，所以压掉 oxlint 执行的规则也写 `eslint-disable`。
 * 但这条规则在 ESLint 里是关掉的，ESLint 看不到它的报错，会把注释报成未使用（reportUnusedDisableDirectives）。
 * oxlint 自己的 `--report-unused-disable-directives` 也不能代替：它反过来把压掉 ESLint 规则的注释都报成未使用。
 *
 * 所以给脚本文件加一个 processor，在 ESLint 的结果里去掉这类报错：只去掉在这个文件上交给了 oxlint 的规则，
 * 点名 ESLint 规则的注释照常检查。代价是压掉 oxlint 规则的注释不再检查是否过期。
 *
 * processor 只能有一个，`.vue` 已经有 eslint-plugin-vue 的 processor（处理模板里的注释），传入 `vueProcessor` 时包在它外面。
 * @param oxlintConfigs eslint-plugin-oxlint 生成的配置：每段关掉一批由 oxlint 执行的规则，`files` 是它们生效的文件
 */
export function oxlintDirectives(
  oxlintConfigs: Config[],
  options: { tsconfigRootDir: string; vueProcessor?: Linter.Processor },
): Config[] {
  if (oxlintConfigs.length === 0) return []
  const { tsconfigRootDir, vueProcessor } = options

  /** 每段配置的 glob 先编译好（每个文件都要匹配）；没写 files 的段对所有文件生效 */
  const scopes = oxlintConfigs.map((config) => ({
    base: config.basePath ?? tsconfigRootDir,
    matchers: config.files
      ?.flat()
      .flatMap((glob) => (typeof glob === 'string' ? [new Minimatch(glob, { dot: true })] : [])),
    rules: Object.keys(config.rules ?? {}),
  }))

  /** 在这个文件上由 oxlint 执行（ESLint 里关掉）的规则；glob 按 ESLint 的方式相对 basePath（没写时是配置目录）匹配 */
  const oxlintRulesFor = (filename: string): Set<string> => {
    const absolute = path.resolve(tsconfigRootDir, filename)
    const matched = scopes.filter(({ base, matchers }) => {
      const relative = path.relative(base, absolute)
      return !matchers || matchers.some((matcher) => matcher.match(relative))
    })
    return new Set(matched.flatMap((scope) => scope.rules))
  }

  /**
   * 去掉报告里由 oxlint 执行的规则：全部是就整条去掉；只有一部分是时只报其余的规则，
   * 并去掉自动修复（ESLint 的修复会把点名的规则一起从注释里删掉）。
   * 这类报告很少，`oxlintRules` 用到时才计算
   */
  const withoutOxlintRules = (
    message: Linter.LintMessage,
    oxlintRules: () => Set<string>,
  ): Linter.LintMessage[] => {
    const description =
      message.ruleId === null
        ? UNUSED_DISABLE_DIRECTIVE.exec(message.message)?.groups?.rules
        : undefined
    if (!description) return [message]
    const named = Array.from(
      description.matchAll(/'(?<rule>[^']+)'/g),
      (match) => match.groups?.rule ?? '',
    )
    const offRules = oxlintRules()
    const eslintRules = named.filter((rule) => !offRules.has(rule))
    if (eslintRules.length === named.length) return [message]
    if (eslintRules.length === 0) return []
    const { fix: _fix, ...rest } = message
    const list = eslintRules.map((rule) => `'${rule}'`).join(', ')
    return [
      {
        ...rest,
        message: `Unused eslint-disable directive (no problems were reported from ${list}).`,
      },
    ]
  }

  const processor = (inner?: Linter.Processor): Linter.Processor => ({
    // ESLint 的缓存要求 processor 带 meta（用来计算配置的 hash）
    meta: {
      name: `@ruleo/eslint-config/oxlint-directives${inner?.meta?.name ? `+${inner.meta.name}` : ''}`,
    },
    supportsAutofix: !inner || inner.supportsAutofix === true,
    preprocess: (text, filename) => (inner?.preprocess ? inner.preprocess(text, filename) : [text]),
    postprocess: (messages, filename) => {
      const merged = inner?.postprocess ? inner.postprocess(messages, filename) : messages.flat()
      let oxlintRules: Set<string> | undefined
      const getOxlintRules = (): Set<string> => {
        oxlintRules ??= oxlintRulesFor(filename)
        return oxlintRules
      }
      return merged.flatMap((message) => withoutOxlintRules(message, getOxlintRules))
    },
  })

  return [
    { name: 'ruleo/oxlint/directives', files: GLOB_SOURCES, processor: processor() },
    ...(vueProcessor
      ? [
          {
            name: 'ruleo/oxlint/directives-vue',
            files: [GLOB_VUE],
            processor: processor(vueProcessor),
          },
        ]
      : []),
  ]
}
