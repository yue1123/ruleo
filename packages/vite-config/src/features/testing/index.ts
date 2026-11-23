/**
 * testing()：Vitest 的约定默认值，作为插件写进 vite.config.ts 的 plugins。
 * 只补缺省值，要改哪项直接在 vite.config.ts 里写原生的 `test` 字段。
 */

// 使用方引入 testing 时要顺带得到 vitest/config 对 Vite UserConfig 的扩充（`test` 字段），不用自己写三斜线指令。
// 下面的 import 只在仓库内（直接用源码）起作用：testing() 的签名里没有 vitest 的类型，打包类型声明时这条 import 会被摇掉。
// 带 preserve="true" 的指令会原样留在 dist/vitest.d.mts 里（test/package.test.ts 守着），去掉 preserve 就不会保留
/// <reference types="vitest/config" preserve="true" />

import type { Plugin } from 'vite'
// 不能写成 `import type {} from`：lint 的自动修复会把它删掉，仓库内的扩充随之消失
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
