# @ruleo/cli

`ruleo`：把项目里常用的检查和说明收进一个命令，内置功能和团队自己的命令都用插件实现。本文只是速查，正文在文档站的「CLI」栏目（源文件在 [`docs/cli/`](https://github.com/yue1123/ruleo/blob/main/docs/cli/)）：[命令一览](https://github.com/yue1123/ruleo/blob/main/docs/cli/index.md)、[安装、卸载和更新](https://github.com/yue1123/ruleo/blob/main/docs/cli/install.md)、[使用](https://github.com/yue1123/ruleo/blob/main/docs/cli/usage.md)、[命令参考](https://github.com/yue1123/ruleo/blob/main/docs/cli/reference.md)、[写一个插件](https://github.com/yue1123/ruleo/blob/main/docs/cli/plugins.md)、[插件 API](https://github.com/yue1123/ruleo/blob/main/docs/cli/plugin-api.md)、[开发 ruleo](https://github.com/yue1123/ruleo/blob/main/docs/cli/development.md)。为什么这样设计见「架构决策 → ruleo CLI」（[`docs/design/decisions/ruleo-cli.md`](https://github.com/yue1123/ruleo/blob/main/docs/design/decisions/ruleo-cli.md)），进度见 [`docs/cli/roadmap.md`](https://github.com/yue1123/ruleo/blob/main/docs/cli/roadmap.md)。

> 现在有 `check`、`info`、`turbo-discover`、`run`、`deps`、`i18n`、`create`、`upgrade-template`、`generate`、`templates`、`ai`、`self-update`、`changelog`、`completion`、`bug` 十五个内置命令；`explain` 还没做，原计划的 `sync` 由 `ai` 取代。

## 使用

装在项目里（`pnpm add -D @ruleo/cli`）用 `pnpm ruleo <命令>` 调用，全局安装（`pnpm add -g @ruleo/cli`）的去掉 `pnpm`：

```sh
pnpm ruleo --help              # 命令列表和每个命令来自哪个插件，加 --json 输出结构化的列表
pnpm ruleo <命令> --help       # 命令的参数、位置参数、子命令；子命令也有自己的：pnpm ruleo check lint --help
pnpm ruleo check               # 全部检查：typecheck、lint、lint:style、depcheck、knip、test、i18n、turbo，加上插件加进来的
pnpm ruleo check lint test     # 只跑写了名字的几条
pnpm ruleo check --changed     # 只查这次改动影响到的包
pnpm ruleo info                # 项目结构：仓库形态、每个包的框架和脚本、分层表、目录约定
pnpm ruleo info layers --json  # 只看分层，给程序读
pnpm ruleo turbo-discover      # 检查 monorepo 的 turbo 配置，--patch 输出改法的 git diff
pnpm ruleo run                 # 搜索、选一个包的脚本运行（要接着终端）
pnpm ruleo run cli test -- test/run  # 直接运行 @ruleo/cli 的 test 脚本，-- 后面的参数原样交给脚本
pnpm ruleo run --json          # 列出根目录和各包的全部脚本
pnpm ruleo deps                # 哪些依赖可以升、哪些不能升和为什么；update 升级
pnpm ruleo deps catalog vue    # 把几个包都写了的 vue 提取到 pnpm-workspace.yaml 的 catalog
pnpm ruleo i18n check --json   # 参数原样转给项目里装的 x18n（i18n 文案），--help 也是它的
pnpm ruleo create my-app -t vue-app  # 创建项目，和 pnpm create @ruleo 一样
pnpm ruleo upgrade-template    # 已经创建的项目跟上新的模板，--patch 只看改法
pnpm ruleo generate list       # 列出模板仓库里的生成器（只写 generate 也一样），加 --json 给程序读
pnpm ruleo generate new page orders/index --set title=订单  # 按生成器新建文件，--patch 只输出 git diff
ruleo templates init my-templates  # 新建自己的模板仓库，带项目模板和页面、组件、hook 生成器
pnpm ruleo ai init <团队仓库>  # 接入团队仓库（克隆到 ~/.ruleo/ai/），--scope user 写进家目录
pnpm ruleo ai pull             # 把团队的 rules、skills、MCP、hooks 写进 Claude Code、Cursor、Copilot、Codex、Antigravity
pnpm ruleo ai                  # 不拉取，看还差什么；uninstall 撤回 ruleo 写过的内容（--tool 只撤某个工具的）
pnpm ruleo ai push             # 把改过的规则和 skill 推到团队仓库的新分支
pnpm ruleo ai auto-sync on     # 会话开始时自动在后台 pull
ruleo self-update              # 更新全局安装的 ruleo，再显示更新日志；--check 只查有没有新版本
ruleo changelog --since 1.2.0  # 某个版本以后的更新日志，不写 --since 只看当前版本
ruleo bug                      # 把 ruleo 最近出的错整理成 issue：复制内容，打开新建 issue 的页面
```

`package.json` 的脚本里直接写 `ruleo <命令>`。`check` 的子命令调用各包的同名脚本（有 turbo.json 时经 turbo），`--changed` 的范围是当前分支从主分支分叉后的全部改动。

`ai` 只改自己写过的东西：账本记下写进去的每个文件、MCP 和 hook 条目的哈希，你改过的保留、不是 ruleo 写的跳过（`--force` 才动），写进项目的文件列进 `.git/info/exclude`。

`info` 的分层表来自项目自己的 `.dependency-cruiser.*`：加载它，再向项目装的 `@ruleo/depcruise-config` 要这份配置的说明，给出的是实际生效的分层，每一层标出目录建了没有。没配依赖检查的项目这一块写「跳过」。

在终端里运行时，每天在后台查一次新版本，有的话在下一次的结果后面提示；更新以后第一次运行显示更新日志。用 `ruleo create` 创建的项目，模板有更新时也这样提示，带上改了什么的链接。agent、CI、管道和 `--json` 里没有提示，`NO_UPDATE_NOTIFIER=1` 关掉。

语法是 `pnpm ruleo [全局参数] <命令> [子命令] [参数]`，全局参数写在哪里都行，命令自己的参数写在命令名后面。`check`、`info` 一次可以执行几条子命令，不写就全部执行；`deps`、`generate`、`ai` 每次执行一条，子命令名要紧跟在命令名后面。

| 全局参数       | 作用                                                       |
| -------------- | ---------------------------------------------------------- |
| `--json`       | 输出 JSON（报错也是）；每一项带 `status` 和 `durationMs`   |
| `--patch`      | 只输出各项给出的改法（git diff），可以直接交给 `git apply` |
| `--debug`      | 在 stderr 打印每一步做了什么、花了多久，报错带原因和堆栈   |
| `--help`、`-h` | 帮助                                                       |

退出码：`0` 通过、`1` 发现问题、`2` 命令本身出错（报错第一行是改法，`--json` 里带稳定的 `code`）。结果只写到 stdout，日志和调试信息写到 stderr。`run` 运行脚本时例外：终端交给脚本，退出码是脚本的。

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
  // 往别的命令里加子命令：pnpm ruleo check i18n-keys
  subcommands: {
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
- `run` 返回 `{ ok, issues?, data?, text?, patch?, exitCode? }`，由内核输出；要告诉使用者怎么改时抛 `UsageError`。设了 `exitCode` 就按它退出、不输出状态行（和别的几条一起执行的子命令不能设）
- 上下文：`args`、`options`、`cwd`、`root`、`config`（`ruleo.config.ts` 里除 `plugins` 以外的部分）、`env`、`self`（这个 ruleo 和 Node 的路径）、`updates`（ruleo 自己的版本、最新版本和更新日志）、`mode`、`log`、`progress`、`signal`、`workspace`（`packages()`、`packageOf(file)`、`affected()`）、`terminal`、`foreground`。运行工具和 git 由插件自己调用
- 要等一会儿的步骤（联网、起子进程）用 `progress('拉取模板仓库', () => …)` 包上：终端里显示正在做什么，做完自己清掉；管道、agent 和 CI 里什么都不写。任务里不能提问，也不能用同步的 `spawnSync`
- 要把终端交给子进程（运行使用者的脚本）时用 `foreground(命令, 参数, { cwd })`，它返回子进程的退出码；子进程运行期间 Ctrl+C 由子进程处理，ruleo 等它退出。`terminal` 只在接着终端、且不是 CI 和 agent 时才有，自己读按键时用它，调 `foreground` 之前还原
- 往 `check` 里加的子命令，`args` 是 `check` 的参数（几条共用）：`--changed` 时用 `workspace.affected()` 拿这次改动影响到的包
- 命令不写 `run`、写 `subcommands` 就是带子命令的命令。默认每次只执行一条，各有自己的 `args`，`default` 指定只写命令名时执行哪一条；写了 `multiple: true` 的，不写子命令时全部执行，参数声明在命令上、几条共用，别的插件能往里加
- 内置命令可以写 `standalone: true`，声明不依赖项目配置：`ruleo.config.ts` 读不了、里面的插件注册不上时，只警告一句、只用内置插件照常执行（`create`、`self-update`、`changelog`）。外部插件写了报 `PLUGIN_INVALID`：它们本身就来自 `ruleo.config.ts`
- 写了 `passthrough: true` 的命令，命令名后面的词不解析，全部放进唯一的 variadic 位置参数，用来把参数原样转给别的工具（`i18n`）；ruleo 的全局参数只认写在命令名前面的
- 往 `info` 里加的子命令（`subcommands: { info: { … } }`）用来把团队自己的约定告诉 agent：`text` 是给人看的那一段，`data` 是 `--json` 里的结构
- `text` 要带颜色时看 `mode.color`：只在它是 true 时加（终端里才是），用 `node:util` 的 `styleText(…, { validateStream: false })`；管道、`--json` 和 agent 拿到的必须是纯文本

插件能新增命令、往声明了 `multiple: true` 的命令里加子命令；任何重名都报错，不能替换或关闭别人的命令和子命令。插件 API 只从 `@ruleo/cli` 导出（测试入口在 `@ruleo/cli/testing`），1.0 之前是实验性的，见 [`docs/cli/plugin-api.md`](https://github.com/yue1123/ruleo/blob/main/docs/cli/plugin-api.md)。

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
    // 假的「这次改动的文件」：workspace.affected() 按它算，不碰 git
    changedFiles: ['packages/web/src/main.ts'],
  },
)

// 走完整的流程：读 cwd 里的 ruleo.config.ts、解析参数、执行、输出
const { exitCode, stdout, stderr } = await runCli(['check', '--json'], { cwd: '/path/to/project' })
```
