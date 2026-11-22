/**
 * 环境变量带类型：值解析成布尔值、数字、JSON（`parse.ts`），并根据 `.env*` 文件生成 `ImportMetaEnv` 的类型（`declaration.ts`）。
 *
 * - 解析后的值通过 `define` 交给 Vite：`import.meta.env.X` 和整个 `import.meta.env`
 *   在 dev / build / Vitest 里都是解析后的值
 * - 类型文件内容没变时不写，写失败直接报错
 */

import type { Plugin } from 'vite'

import path from 'node:path'
import { resolveEnvPrefix } from 'vite'

import { defineDefaults } from './parse.ts'
import { writeGeneratedFile } from '../../shared/files.ts'
import { renderDeclaration, committedEnvironmentFiles } from './declaration.ts'

export interface EnvironmentOptions {
  /**
   * 生成类型文件的位置（相对项目根目录），`false` 不生成
   * @default 'src/environment.d.ts'
   */
  dts?: false | string
}

export function environmentPlugin(options: EnvironmentOptions): Plugin {
  const { dts = 'src/environment.d.ts' } = options
  return {
    name: 'ruleo:env',
    config(config, { mode }) {
      return defineDefaults(config, mode)
    },
    configResolved(config) {
      if (dts === false || config.envDir === false) return
      const content = renderDeclaration(
        committedEnvironmentFiles(config.envDir),
        resolveEnvPrefix({ envPrefix: config.envPrefix }),
      )
      if (content === undefined) return
      const file = path.resolve(config.root, dts)
      writeGeneratedFile(
        file,
        content,
        `无法写入环境变量的类型文件 ${file}：检查路径和权限，或用 conventions({ env: { dts: '...' } }) 换个位置`,
      )
    },
  }
}
