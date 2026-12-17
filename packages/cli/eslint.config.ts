import path from 'node:path'
import { readdirSync } from 'node:fs'

import { defineConfig } from '@ruleo/eslint-config'

/**
 * 内核各模块能引用内核里的哪些模块（之外的一律报错，新增模块要在这里登记一行）。按执行顺序：
 * config → registry → command-line → run → output，后面的阶段不被前面的引用；
 * command-line 只产出解析结果、不执行，run 和 output 都不解析参数；services、updates 只被 run 经上下文用到。
 */
const CORE_DEPENDENCIES: Record<string, string[]> = {
  'src/core/errors.ts': [],
  'src/core/reserved.ts': [],
  'src/core/io.ts': [],
  'src/core/trace.ts': [],
  'src/core/usage.ts': [],
  'src/core/status.ts': [],
  'src/core/display.ts': ['src/core/io.ts', 'src/core/status.ts'],
  'src/core/config.ts': ['src/core/errors.ts'],
  'src/core/services': ['src/core/errors.ts'],
  'src/core/updates': ['src/core/errors.ts', 'src/core/io.ts'],
  'src/core/registry': ['src/core/errors.ts', 'src/core/reserved.ts'],
  'src/core/command-line': [
    'src/core/errors.ts',
    'src/core/reserved.ts',
    'src/core/usage.ts',
    'src/core/registry',
  ],
  'src/core/run': [
    'src/core/errors.ts',
    'src/core/reserved.ts',
    'src/core/io.ts',
    'src/core/trace.ts',
    'src/core/status.ts',
    'src/core/display.ts',
    'src/core/registry',
  ],
  'src/core/output': [
    'src/core/errors.ts',
    'src/core/reserved.ts',
    'src/core/usage.ts',
    'src/core/status.ts',
    'src/core/registry',
    'src/core/run',
  ],
}

/** 内核之外、把各阶段串起来的模块：进程外壳、内核入口、测试入口 */
const ENTRIES = ['src/bin.ts', 'src/main.ts', 'src/testing.ts']

/** 默认拒绝：内核里没在允许表里的模块（包括以后新增、还没登记的）一律不能引用 */
const coreZones = Object.entries(CORE_DEPENDENCIES).map(([target, allowed]) => ({
  target,
  from: 'src/core',
  except: [target, ...allowed].map((module) => `./${path.relative('src/core', module)}`),
  message: `${target} 只能引用 ${[...allowed, 'src/api/'].join('、')}：内核各模块的依赖方向见本包 eslint.config.ts 的 CORE_DEPENDENCIES。`,
}))

/**
 * 内置插件一个目录一个，彼此不互相引用：共用的能力做成内核服务、经 run 的上下文提供，
 * 一个插件要用另一个插件的功能时（check 里的 turbo），由那个插件往命令里加子命令。
 */
const pluginZones = readdirSync(path.join(import.meta.dirname, 'src/plugins'), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => ({
    target: `src/plugins/${name}`,
    from: 'src/plugins',
    except: [`./${name}`],
    message: `内置插件之间不互相引用：src/plugins/${name} 只能引用自己目录里的文件和公开入口 src/index.ts。`,
  }))

export default defineConfig(
  {
    tsconfigRootDir: import.meta.dirname,
    // src/ 在仓库里由 Node 类型擦除直接运行，相对导入要写明后缀
    requireImportExtensions: ['src/**'],
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          // 从仓库根目录跑（Git hooks）时也按本包解析路径
          basePath: import.meta.dirname,
          zones: [
            {
              target: 'src/api',
              from: ['src/core', 'src/plugins', 'src/index.ts', ...ENTRIES],
              message:
                'src/api/ 是插件和内核之间的契约，只放类型、define 函数和两边共用的小工具（displayWidth、suggestion、compareStrings、isRecord），不依赖其他模块。',
            },
            {
              target: 'src/plugins',
              from: ['src/core', 'src/api', ...ENTRIES],
              message:
                '插件只能引用公开入口 src/index.ts，和外部插件用同一套 API；需要内核的能力时，经 run 的上下文提供。',
            },
            {
              target: 'src/core',
              from: ['src/plugins', 'src/index.ts', ...ENTRIES],
              message:
                '内核从 src/api/ 引用类型，不经过公开入口 src/index.ts，也不认识具体的插件。',
            },
            ...coreZones,
            ...pluginZones,
          ],
        },
      ],
      // 用 typescript-eslint 的同名规则：共享配置的 no-restricted-imports 有自己的选项，写在这里会整条覆盖掉
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'node:util',
              importNames: ['parseArgs'],
              message:
                '参数只在 src/core/command-line/ 里解析：其他模块拿解析好的 Invocation，报错的改法也统一写在那里。',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/command-line/**'],
    rules: { '@typescript-eslint/no-restricted-imports': 'off' },
  },
)
