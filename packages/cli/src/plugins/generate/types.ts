/**
 * 生成器的声明（generators.json 解析后的形状），以及 `pnpm ruleo generate --json` 的 `data`。
 * 列表时 data 里原样是这里的 `Generator`：agent 按它写命令，字段改名、删除是破坏性改动。
 */

import type { Framework } from '../../index.ts'

/** 生成器的一个选项，值都是字符串，命令行上写成 `--set 选项=值` */
export interface GeneratorOption {
  description: string
  /** 只接受这几个值；写了它时 default 和 required 一定有一个 */
  choices?: string[]
  /** 没写 `--set` 时的值；没有默认值、也不是必填的选项，值是空字符串 */
  default?: string
  required?: boolean
}

/** 位置参数「名字」怎么写：agent 照着 example 写 */
export interface NameSpec {
  description: string
  /** 项目在 ruleo.config.ts 里写了 example 时是项目的，否则是模板仓库的 */
  example: string
  /** 正则，对整个名字做匹配（不用自己写 ^ 和 $） */
  pattern?: string
  /** 项目在 ruleo.config.ts 的 generate.names 里加的规则：名字还要符合它 */
  project?: { pattern: string; description: string }
}

interface GeneratorCommon {
  /** 生成器名：generators.json 里 generators 的键，kebab-case */
  generator: string
  description: string
  name: NameSpec
  /** 键是 camelCase 的选项名 */
  options: Record<string, GeneratorOption>
}

/**
 * 模板目录（相对模板仓库根目录）和写到哪里。目录里的每个文件对应一个输出文件，路径相对基准目录：
 * `base: 'package'` 是目标包的目录，`base: 'root'` 是仓库根目录。
 * 不分框架时只有一个目录（files）；分框架时每个框架一个（frameworks），按目标包的框架选，
 * 所以 frameworks 只能配 `base: 'package'`：仓库根目录没有框架可选
 */
export type Generator = GeneratorCommon &
  (
    | { base: 'package' | 'root'; files: string }
    | { base: 'package'; frameworks: Partial<Record<Framework, string>> }
  )

/** 一个要生成的文件的结果：不存在 → 新建；已存在且内容相同 → 不动；已存在但内容不同 → 冲突，一个文件都不写 */
export type FileStatus = 'create' | 'unchanged' | 'conflict'

/** `pnpm ruleo generate --json` 的 data */
export interface ListData {
  /** 生成器来自哪里，给人看的说明 */
  source: string
  generators: Generator[]
}

/** `pnpm ruleo generate <生成器> <名字> --json` 的 data */
export interface GenerateData {
  generator: string
  /** 分框架的生成器选了哪个版本 */
  framework?: Framework
  /** 生成器来自哪里，给人看的说明 */
  source: string
  /** 路径相对仓库根目录，用 / 分隔 */
  files: { path: string; status: FileStatus }[]
}
