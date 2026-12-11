/**
 * 环境变量带类型：值解析成布尔值、数字、JSON（`parse.ts`），并根据 `.env*` 文件生成 `ImportMetaEnv` 的类型（`declaration.ts`）。
 *
 * - 解析后的值通过 `define` 交给 Vite：dev / build 里 `import.meta.env.X` 和整个 `import.meta.env` 都是解析后的值
 * - Vitest 会把 `import.meta.env.*` 的 define 挪进 `process.env`（值变成字符串），所以 Vitest 里由本插件自己把
 *   `import.meta.env.X` 换成字面量（`vitest.ts`）；整个 `import.meta.env` 在 Vitest 里仍是字符串
 * - 类型文件内容没变时不写，写失败直接报错；变量删光后旧的类型文件还在时报错
 */

import type { Plugin } from 'vite'

import path from 'node:path'
import { resolveEnvPrefix } from 'vite'

import type { EnvironmentOptions } from './options.ts'

import { defineDefaults } from './parse.ts'
import { replaceEnvironmentDefines } from './vitest.ts'
import { resolveEnvironmentOptions } from './options.ts'
import { writeGeneratedFile } from '../../shared/files.ts'
import { assertNotStale, renderDeclaration, committedEnvironmentFiles } from './declaration.ts'

export type { EnvironmentOptions } from './options.ts'

export function environmentPlugin(options: EnvironmentOptions): Plugin {
  const { dts } = resolveEnvironmentOptions(options)
  /** `config` 钩子补上的 define（用户写了的不算），Vitest 里要自己替换 */
  let defines: Record<string, string> = {}
  let isVitest = false
  return {
    name: 'ruleo:env',
    config(config, { mode }) {
      const defaults = defineDefaults(config, mode)
      // 复制一份：Vitest 会从合并后的配置里删掉这些 define，合并时可能沿用的就是这个对象
      defines = { ...defaults?.define }
      return defaults
    },
    configResolved(config) {
      if (dts === false || config.envDir === false) return
      const file = path.resolve(config.root, dts)
      const content = renderDeclaration(
        committedEnvironmentFiles(config.envDir),
        resolveEnvPrefix({ envPrefix: config.envPrefix }),
      )
      if (content === undefined) {
        assertNotStale(file, config.root)
        return
      }
      writeGeneratedFile(
        file,
        content,
        `无法写入环境变量的类型文件 ${file}：检查路径和权限，或用 conventions({ env: { dts: '...' } }) 换个位置`,
      )
    },
    // 只有 Vitest 会调用这个钩子：dev / build（包括 --mode test）都不替换，交给 Vite 的 define
    configureVitest() {
      isVitest = true
    },
    transform: {
      // 排在其他插件之后：.vue、.tsx 都已经转成 JS，Vitest 也已经改写过 import.meta.env
      order: 'post',
      filter: { code: 'import.meta.env' },
      handler(code, id) {
        if (!isVitest) return
        return replaceEnvironmentDefines(code, id, defines)
      },
    },
  }
}
