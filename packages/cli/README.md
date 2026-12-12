# @ruleo/cli

`repo`：把项目里常用的检查和说明收进一个命令，内置功能和团队自己的命令都用插件实现。本文只是速查，为什么这样设计见文档站的「架构决策 → ruleo CLI」（源文件 [`docs/design/decisions/ruleo-cli.md`](../../docs/design/decisions/ruleo-cli.md)），进度见 [`docs/contributing/ruleo-cli.md`](../../docs/contributing/ruleo-cli.md)。

> 目前只有内核骨架：内置的只有一个空的 `check`，单项由插件加进来。

## 使用

装成 devDependency，一律用 `pnpm repo <命令>` 调用：

```sh
pnpm repo --help              # 命令列表和每个命令来自哪个插件，加 --json 输出结构化的列表
pnpm repo <命令> --help       # 命令的参数、位置参数，组命令的单项
pnpm repo check               # 跑各插件加进 check 的全部单项
pnpm repo check lint i18n     # 只跑写了名字的单项
```

语法是 `pnpm repo [全局参数] <命令> [参数]`，全局参数写在命令名前后都行，命令自己的参数写在命令名后面。

| 全局参数       | 作用                                                       |
| -------------- | ---------------------------------------------------------- |
| `--json`       | 输出 JSON（报错也是）；每一项带 `status` 和 `durationMs`   |
| `--patch`      | 只输出各项给出的改法（git diff），可以直接交给 `git apply` |
| `--debug`      | 在 stderr 打印每一步做了什么、花了多久，报错带原因和堆栈   |
| `--help`、`-h` | 帮助                                                       |

退出码：`0` 通过、`1` 发现问题、`2` 命令本身出错（报错第一行是改法，`--json` 里带稳定的 `code`）。结果只写到 stdout，日志和调试信息写到 stderr。

## 配置和插件

项目根目录的 `ruleo.config.ts`（从 cwd 往上找最近的一个，用 Node 原生类型擦除加载）：

```ts
import { defineConfig } from '@ruleo/cli'

import { deploy } from './scripts/repo/deploy/index.ts'

export default defineConfig({ plugins: [deploy({ registry: 'https://registry.example' })] })
```

```ts
// scripts/repo/deploy/index.ts：入口只放声明
import { definePlugin, defineArguments } from '@ruleo/cli'

export interface DeployOptions {
  registry: string
}

export const previewArguments = defineArguments({
  positionals: [{ name: 'app', description: '部署哪个应用', required: true }],
  options: {
    env: {
      type: 'string',
      choices: ['staging', 'production'],
      default: 'staging',
      description: '目标环境',
    },
    'dry-run': { type: 'boolean', short: 'n', description: '只看会做什么' },
  },
})

export const deploy = definePlugin({
  name: 'deploy',
  apiVersion: 1,
  commands: {
    'deploy:preview': {
      description: '把当前分支部署到预览环境',
      args: previewArguments,
      run: () => import('./preview.ts'),
    },
  },
  items: {
    check: {
      'i18n-keys': { description: '多语言文案的键是否齐全', run: () => import('./i18n-keys.ts') },
    },
  },
})
```

```ts
// scripts/repo/deploy/preview.ts：执行到这条命令时才加载
import type { DeployOptions, previewArguments } from './index.ts'

import { defineRun, UsageError } from '@ruleo/cli'

export const run = defineRun<typeof previewArguments, DeployOptions>(
  async ({ args, options, workspace }) => {
    const owner = await workspace.packageOf(args.app)
    if (owner === undefined)
      throw new UsageError(`${args.app} 不在仓库里，写一个 packages/ 下的目录。`)
    return { ok: true, text: `已部署 ${owner.name} 到 ${options.registry}（${args.env}）` }
  },
)
```

- `run` 一律写成动态 import：插件入口只放声明，`--help` 和别的命令都不会加载这个模块
- 参数用 `defineArguments` 单独声明，`context.args` 的类型从它推出；`run` 指向的模块和声明对不上时编译失败
- 传给插件工厂的选项经 `context.options` 交给 `run`
- `run` 返回 `{ ok, issues?, data?, text?, patch? }`，由内核输出；要告诉使用者怎么改时抛 `UsageError`
- 上下文：`args`、`options`、`cwd`、`root`、`mode`、`log`、`signal`、`workspace`。运行工具和 git 由插件自己调用
- 声明里写 `group: true`（不写 `run`）的是组命令，其他插件用 `items` 往里加单项

插件能新增命令、往组命令里加单项；任何重名都报错，不能替换或关闭别人的命令和单项。插件 API 只从 `@ruleo/cli` 导出，1.0 之前是实验性的。

## 测试插件

```ts
import { runCli, runCommand } from '@ruleo/cli/testing'

// 只执行一条命令的 run，上下文是假的，不起进程
const { result, logs } = await runCommand(
  deploy({ registry: 'https://registry.example' }),
  'deploy:preview',
  {
    args: { app: 'packages/web', env: 'staging' },
    root: '/repo',
    packages: [{ name: '@x/web', dir: 'packages/web' }],
  },
)

// 走完整的流程：读 cwd 里的 ruleo.config.ts、解析参数、执行、输出
const { exitCode, stdout, stderr } = await runCli(['check', '--json'], { cwd: '/path/to/project' })
```
