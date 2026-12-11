/**
 * testing：Vitest 的约定默认值，由 conventions({ testing }) 开关（默认开启）。
 * 只补缺省值，要改哪项直接在 vite.config.ts 里写原生的 `test` 字段。
 *
 * `test` 字段的类型由使用方在 vite.config.ts 第一行写引用 `vitest/config` 的三斜线指令，
 * 本包的类型声明里不带 Vitest：没装 Vitest 的项目也能通过类型检查（注释里不写指令原文，见 docs/contributing/vite.md）。
 */

import type { Plugin } from 'vite'
// 在本包自己的类型检查里带上 vitest/config 对 Vite 类型的扩充（`test` 字段、`configureVitest` 钩子）。
// 签名里用不到 Vitest 的类型，打包类型声明时这条 import 会被摇掉（test/package.test.ts 守着）。
// 不能写成 `import type {} from`：lint 的自动修复会把它删掉，扩充随之消失
import type { ViteUserConfig } from 'vitest/config'

import path from 'node:path'
import { existsSync } from 'node:fs'

import { ConventionsError } from '../../shared/errors.ts'
import { missingDefaults } from '../../shared/defaults.ts'

const DEFAULT_SETUP_FILE = './src/test-setup.ts'

export function testingPlugin(): Plugin {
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
