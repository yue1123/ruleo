import type { Rule, ESLint } from 'eslint'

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
    message: `内置插件之间不互相引用：src/plugins/${name} 只能引用自己目录里的文件和公开入口 src/index.ts。要用另一个插件的功能，由那个插件往命令里加子命令，或把共用的部分做成内核服务、经上下文提供。`,
  }))

/**
 * 下面每条规则的选择器和报错，写进 settings：ESLint 的缓存只看配置、不看规则的实现，
 * 不写的话改了选择器 `pnpm lint` 还是给出缓存里的旧结果。
 */
const restrictions: string[] = []

/**
 * 内置插件里几条「只能在某处做某事」的约定，各是一条规则：选择器命中就报，报错写明改法。
 * 不用 no-restricted-syntax：共享配置已经给它写了选项，这里再写会整条覆盖掉。
 */
function restricted(selector: string, message: string): Rule.RuleModule {
  restrictions.push(selector, message)
  return {
    meta: { type: 'problem', schema: [] },
    create: (context) => ({
      [selector]: (node: Rule.Node) => {
        context.report({ node, message })
      },
    }),
  }
}

const pluginRules: ESLint.Plugin = {
  rules: {
    'no-stdio-inherit': restricted(
      "Property[key.name='stdio'][value.value='inherit'], Property[key.name='stdio'] > ArrayExpression > Literal[value='inherit']",
      "把终端交给子进程用上下文的 foreground(命令, 参数, { cwd })，不要自己 spawn 再 stdio: 'inherit'：子进程运行期间的 SIGINT、SIGTERM 由进程外壳 src/shell.ts 处理，插件自己起的子进程按 Ctrl+C 时 ruleo 会先退出。",
    ),
    'ai-no-child-process': restricted(
      ':matches(ImportDeclaration, ImportExpression)[source.value=/^(node:)?child_process$/]',
      'ai 插件里运行 git 只经过 src/plugins/ai/git.ts 的 git / gitBytes：它去掉继承来的 GIT_DIR 等变量（在 git hook 里运行时指向使用者的项目，reset --hard 会打过去），并去掉报错里的密码。',
    ),
    'ai-no-write-file': restricted(
      'CallExpression[callee.name=/^writeFile(Sync)?$/], CallExpression[callee.property.name=/^writeFile(Sync)?$/]',
      '各工具的配置和 ruleo 的账本用 src/plugins/ai/files.ts 的 writeFileSafely 写（先写旁边再改名）：~/.claude.json 写坏一半，丢的是使用者的全部设置。临时文件、占锁这类确实要直接写的，加 eslint-disable 并写明原因。',
    ),
    // 下面四条对整个 src/ 都适用（内核和内置插件），test/restrictions.test.ts 故意违反来确认它们会报
    'no-process': restricted(
      "MemberExpression[object.name='process']:not([property.name=/^(platform|version|versions)$/]), VariableDeclarator[init.name='process'], MemberExpression[object.name='globalThis'][property.name='process']",
      '要读写的从 Io 拿（内核，见 src/core/io.ts）或从上下文拿（插件：env、cwd、self、signal、log、foreground），不要碰 process：只有入口 src/bin.ts 和进程外壳 src/shell.ts 碰它，测试里给的环境变量、目录和输出才管用。process.platform、process.version(s) 可以读，它们不随这次运行变。',
    ),
    'no-sync-child-process': restricted(
      'ImportSpecifier[imported.name=/^(spawn|execFile|exec)Sync$/], MemberExpression[property.name=/^(spawn|execFile|exec)Sync$/]',
      '起子进程用异步的 spawn / execFile（要等结果就 promisify）：同步的会卡住事件循环，运行中的状态画不出来，Ctrl+C 也收不到。',
    ),
    'style-text-stream': restricted(
      "CallExpression[callee.name='styleText'][arguments.length<3]",
      'styleText 的第三个参数写上 { validateStream: false }：要不要上色内核已经判断过了（mode.color），不写的话 Node 会再去看 process.stdout，和内核的判断对不上。',
    ),
    'bin-no-static-import': restricted(
      String.raw`ImportDeclaration[importKind!='type'][source.value=/^\.(?!\u002Flaunch\.ts$)/], ExportNamedDeclaration[source.value=/^\./], ExportAllDeclaration[source.value=/^\./]`,
      '本包的模块在 bin.ts 里用 await import() 加载，只要类型就写 import type（只有决定交不交的 ./launch.ts 可以静态引用，它只用 node: 模块）：静态 import 先于编译缓存打开执行，内核就进不了缓存；交给项目里的 ruleo 时，外壳也一样都不能注册。',
    ),
  },
}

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
  {
    files: ['src/plugins/**/*.ts'],
    plugins: { cli: pluginRules },
    rules: { 'cli/no-stdio-inherit': 'error' },
  },
  {
    files: ['src/plugins/ai/**/*.ts'],
    ignores: ['src/plugins/ai/git.ts'],
    rules: { 'cli/ai-no-child-process': 'error' },
  },
  {
    files: ['src/plugins/ai/**/*.ts'],
    ignores: ['src/plugins/ai/files.ts'],
    rules: { 'cli/ai-no-write-file': 'error' },
  },
  {
    files: ['src/**/*.ts'],
    plugins: { cli: pluginRules },
    rules: { 'cli/no-sync-child-process': 'error', 'cli/style-text-stream': 'error' },
  },
  {
    // 入口、进程外壳和测试入口（把 Io 接到当前进程上）以外都不碰 process；launch.ts 要用的由 bin.ts 传进去
    files: ['src/**/*.ts'],
    ignores: ['src/bin.ts', 'src/shell.ts', 'src/testing.ts'],
    plugins: { cli: pluginRules },
    rules: { 'cli/no-process': 'error' },
  },
  {
    files: ['src/bin.ts'],
    plugins: { cli: pluginRules },
    rules: { 'cli/bin-no-static-import': 'error' },
  },
  { settings: { 'cli/restrictions': restrictions } },
)
