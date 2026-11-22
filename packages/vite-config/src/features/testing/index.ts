/**
 * testing()：Vitest 的约定默认值，作为插件写进 vite.config.ts 的 plugins。
 * 只补缺省值，要改哪项直接在 vite.config.ts 里写原生的 `test` 字段。
 */

import type { Plugin } from 'vite'
// 从 vitest/config 引入类型的同时，也引入了它对 Vite UserConfig 的扩充（`test` 字段）。
// 不能写成 `import type {} from`：lint 的自动修复会把它删掉，扩充随之消失
import type { ViteUserConfig } from 'vitest/config'

import path from 'node:path'
import { existsSync } from 'node:fs'

import { ConventionsError } from '../../shared/errors.ts'
import { missingDefaults } from '../../shared/defaults.ts'

const DEFAULT_SETUP_FILE = './src/test-setup.ts'

export function testing(): Plugin {
  return {
    name: 'ruleo:testing',
    config(config) {
      const defaults: Pick<ViteUserConfig, 'test'> = {
        test: {
          environment: 'jsdom',
          globals: true,
          include: ['src/**/*.test.{ts,tsx}'],
          setupFiles: [DEFAULT_SETUP_FILE],
        },
      }
      return missingDefaults(config, defaults)
    },
    // 只有 Vitest 会调用这个钩子：dev / build（包括 --mode test）都不检查
    configureVitest({ project }) {
      const setupFile = path.resolve(project.config.root, DEFAULT_SETUP_FILE)
      if (project.config.setupFiles.includes(setupFile) && !existsSync(setupFile)) {
        throw new ConventionsError(
          `找不到测试的 setup 文件 ${DEFAULT_SETUP_FILE}：新建这个文件，或在 vite.config.ts 里写 test.setupFiles 指向实际路径（不需要时写 []）`,
        )
      }
    },
  }
}
