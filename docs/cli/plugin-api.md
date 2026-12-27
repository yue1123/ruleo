# 插件 API

写插件时能用的全部接口：`@ruleo/cli` 导出什么、`run` 拿到的上下文里有什么、返回什么。从零写一个插件见 [写一个插件](./plugins)，这一页按条目查。以 `packages/cli/src/api/` 的代码为准，为什么是这个形状见决策的 [修订](/design/decisions/ruleo-cli#revision-kernel)。

::: warning 实验性
1.0 之前可能有不兼容的改动。插件用 `apiVersion: 1` 声明自己按哪一版写，CLI 不支持这一版时报 `PLUGIN_API_VERSION`。
:::

## 包导出了什么 {#exports}

| 入口                 | 导出                                                                                              | 做什么                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `@ruleo/cli`         | `defineConfig`                                                                                    | 写 [`ruleo.config.ts`](#config)                                   |
|                      | `definePlugin`                                                                                    | [声明插件](#define-plugin)，返回在 `ruleo.config.ts` 里调用的工厂 |
|                      | `defineArguments`                                                                                 | [声明一条命令的参数](#arguments)                                  |
|                      | `defineRun`                                                                                       | 写 [`run`](#run)，带上 `args` 和选项的类型                        |
|                      | `UsageError`                                                                                      | [使用者能修的错](#usage-error)                                    |
|                      | `suggestion`、`displayWidth`、`compareStrings`、`isRecord`、`unreachableHint`、`ruleoCommand`     | [几个小工具](#helpers)，行为和内核一致                            |
|                      | 类型：`Context`、`Result`、`Issue`、`Plugin`、`Config`、`WorkspacePackage`、`Affected`、`Mode` 等 | 上面这些用到的类型                                                |
| `@ruleo/cli/testing` | `runCommand`、`runCli`                                                                            | [测试入口](#testing)：在当前进程里跑，不起 ruleo 的进程           |

`define*` 只为带上类型，除了 `definePlugin` 记下选项，其余原样返回传进去的值。

## ruleo.config.ts {#config}

ruleo 从运行的目录往上找最近的一个 `ruleo.config.ts`，它所在的目录就是仓库根目录（上下文的 `root`）。文件默认导出配置，只认四个键：

```ts
import { defineConfig } from '@ruleo/cli'

import { deploy } from './scripts/ruleo/deploy/index.ts'

export default defineConfig({
  plugins: [deploy({ registry: 'https://registry.example' })],
  template: { name: 'vue-app', source: 'git@git.example.com:web/templates.git', ref: 'main' },
  scriptInfo: { common: { mock: '启动接口 mock' } },
  generate: { source: 'git@git.example.com:web/templates.git', ref: 'v1.2.0' },
})
```

| 键           | 是什么                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------- |
| `plugins`    | 插件工厂的返回值。排在前面的先注册，帮助里按这个顺序列在内置命令后面                        |
| `template`   | 项目来自哪个模板，由 `ruleo create` 写上，见 [记下的模板来源](/reference/create#provenance) |
| `scriptInfo` | `ruleo run` 列表里的 [脚本说明](./reference#script-descriptions)                            |
| `generate`   | `ruleo generate` 的 [模板仓库和名字规则](./reference#generate-config)                       |

文件由 Node 原生的类型擦除加载：相对导入带 `.ts` 后缀，只能用可擦除的语法。加载失败报 `CONFIG_LOAD_FAILED`（刚克隆的项目还没装依赖时也是它，提示先 `pnpm install`），键名写错报 `CONFIG_INVALID`。

## definePlugin {#define-plugin}

```ts
// scripts/ruleo/deploy/index.ts：入口只有声明
import { definePlugin, defineArguments } from '@ruleo/cli'

export interface DeployOptions {
  registry: string
}

// 参数单独写成一个常量：命令的声明引用它，run 模块引用它的类型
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
      run: () => import('./preview.ts'), // 执行到时才加载
    },
  },
  // 往别的命令里加子命令：第一层是命令名，第二层是子命令名，命令行上写 pnpm ruleo check i18n-keys
  subcommands: {
    check: {
      'i18n-keys': { description: '多语言文案的键是否齐全', run: () => import('./i18n-keys.ts') },
    },
  },
})
```

| 字段          | 是什么                                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| `name`        | 插件名，输出里标来源用。和内置插件或别的插件同名报 `PLUGIN_DUPLICATE`                                                |
| `apiVersion`  | 按哪一版插件 API 写，现在是 `1`                                                                                      |
| `commands`    | 新增的命令：命令名 → 声明。和已有的命令重名报 `COMMAND_CONFLICT`                                                     |
| `subcommands` | 往别的命令里加子命令：命令名 → (子命令名 → 声明)。那个命令要是 [一次可以执行几条的](#subcommands)（`check`、`info`） |

一条命令的声明：

| 字段          | 是什么                                                                                        |
| ------------- | --------------------------------------------------------------------------------------------- |
| `description` | 一句话说明，出现在帮助里。必填                                                                |
| `aliases`     | 别名，如 `['g']`：命令行上写它和写命令名一样，见下面的 [别名](#aliases)                       |
| `args`        | [参数的声明](#arguments)，没有参数不写                                                        |
| `run`         | `() => import('./xxx.ts')`，那个模块导出 `run`。普通命令必填，带子命令的命令不能写            |
| `subcommands` | 子命令：子命令名 → `{ description, aliases?, args?, run }`，见 [带子命令的命令](#subcommands) |
| `multiple`    | `true`：一次可以执行几条子命令，别的插件能往里加                                              |
| `default`     | 每次只执行一条的命令，只写命令名时执行哪一条子命令                                            |
| `passthrough` | `true`：命令名后面的词原样交给 `run`，见下面的 [原样转发](#passthrough)                       |

- 命令名、子命令名只能用小写字母、数字和 `-`，以字母开头，可以用 `:` 分段（`deploy:preview`）；参数名、位置参数名同样的字符，不能用 `:`
- 写了不认识的字段、名字不合规则、声明互相矛盾，注册时报 `PLUGIN_INVALID`，报错里写着是哪个插件的哪一条、怎么改
- 参数名不能和全局参数重名（`json`、`patch`、`debug`、`help`），也不能以 `no-` 开头；简写不能用 `-h`，同一条命令里不能重复
- 插件只能新增。任何重名都报错，没有「覆盖」

### 别名 {#aliases}

命令和子命令都可以写 `aliases`，给太长或最常敲的名字一个短的写法。内置的 `turbo-discover`、`generate`、`self-update`、`run` 分别是 `td`、`g`、`up`、`r`：

```ts
commands: {
  'deploy:preview': {
    description: '发布预览环境',
    aliases: ['dp'], // pnpm ruleo dp 等于 pnpm ruleo deploy:preview
    run: () => import('./preview.ts'),
  },
},
```

| 约定     | 内容                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 写法     | 和名字同样的规则；不能和自己的名字相同，不能写两次，写错报 `PLUGIN_INVALID`                                                                   |
| 重名     | 命令的别名和所有命令名、别名一起查，重名报 `COMMAND_CONFLICT`；子命令的别名和同一条命令下的子命令名、别名一起查，重名报 `SUBCOMMAND_CONFLICT` |
| 输出     | 只在命令行上起作用：状态行、`--json` 的 `name`、报错、`runCommand` 一律用名字                                                                 |
| 帮助     | 跟在名字后面（`generate, g`），命令的帮助里另起一行 `别名：g`；`--help --json` 里有别名的条目带 `aliases`                                     |
| 加子命令 | 插件顶层的 `subcommands` 写命令名，不认别名                                                                                                   |

别名占的是所有插件共用的名字，单个字母尤其容易撞上，只给常用、又确实长的名字加。

### 原样转发 {#passthrough}

把参数转给别的命令行工具的命令（内置的 `i18n` 转给 x18n）写 `passthrough: true`：内核不解析命令名后面的词，全部放进唯一的位置参数，`run` 拿去起子进程。

```ts
export const toolArguments = defineArguments({
  positionals: [{ name: 'args', description: '原样转给 tool 的参数', variadic: true }],
})

commands: {
  tool: {
    description: '运行项目里装的 tool',
    passthrough: true,
    args: toolArguments,
    run: () => import('./tool.ts'), // foreground(self.node, [入口, ...args.args], { cwd })
  },
},
```

| 约定     | 内容                                                                                                                                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 参数     | `args` 只能声明一个 `variadic` 的位置参数，不能有 `options`；不能和 `subcommands` 一起写。写错报 `PLUGIN_INVALID`                                                                                                                                                        |
| 全局参数 | 只认写在命令名前面的：`pnpm ruleo --help tool` 看 ruleo 的说明，`pnpm ruleo tool --help` 的 `--help` 在 `args` 里，是 tool 的。例外：`--` 之前任何位置的 `--json` 会让 ruleo 自己的报错按 JSON 输出，`--debug` 会打开 ruleo 的调试输出（这两样在解析参数之前就要定下来） |
| 帮助     | 用法里不列全局参数，多一行说明后面的参数原样转发；`--help --json` 里这条命令带 `passthrough: true`                                                                                                                                                                       |
| 补全     | 命令名后面只补文件，不补 ruleo 的参数名                                                                                                                                                                                                                                  |

写在命令名前面的 `--json`、`--patch` 由内核拦下（`PASSTHROUGH_GLOBAL_FLAG`）：ruleo 的输出套不住被转发的工具的输出，`run` 里 `mode.json`、`mode.patch` 总是 false。

## 参数的声明 {#arguments}

`defineArguments({ options, positionals })`。声明是纯数据，`--help`、校验和 `args` 的类型都从它来。

`options` 里的一个 `--名字` 参数：

| 字段          | 是什么                                                                                  |
| ------------- | --------------------------------------------------------------------------------------- |
| `type`        | `'boolean'`（开关，可以写成 `--no-名字`）、`'number'`（写的不是数字时报错）、`'string'` |
| `description` | 帮助里的说明。必填                                                                      |
| `short`       | 单个字母的简写：`'n'` 对应 `-n`                                                         |
| `required`    | 必填                                                                                    |
| `default`     | 没写这个参数时的值，类型和 `type` 一致                                                  |
| `choices`     | 只接受这几个值（只对 `string`），`args` 里的类型就是这几个字面量                        |
| `multiple`    | 可以写多次，值是数组，没写时是空数组（`boolean` 不支持）                                |

`positionals` 里的一个位置参数，按声明的顺序对应命令行里不带 `--` 的词：

| 字段          | 是什么                                     |
| ------------- | ------------------------------------------ |
| `name`        | 在 `args` 里的名字，帮助里写成 `<name>`    |
| `description` | 帮助里的说明。必填                         |
| `required`    | 必填                                       |
| `variadic`    | 收下剩下所有的词，值是数组；只能是最后一个 |

`args` 的类型：

| 声明                                                    | `args` 里的类型       |
| ------------------------------------------------------- | --------------------- |
| `{ type: 'string' }`                                    | `string \| undefined` |
| `{ type: 'string', default: 'x' }` 或 `required`        | `string`              |
| `{ type: 'string', choices: ['a', 'b'], default: 'a' }` | `'a' \| 'b'`          |
| `{ type: 'number', multiple: true }`                    | `number[]`            |
| 位置参数，没写 `required`                               | `string \| undefined` |
| 位置参数，`variadic: true`                              | `string[]`            |

## run {#run}

`run` 所在的模块导出一个叫 `run` 的函数，用 `defineRun<参数的声明, 插件选项>` 写。第二个类型参数是这个 `run` 要用的选项，不用选项时不写：

```ts
// scripts/ruleo/deploy/preview.ts
import type { DeployOptions, previewArguments } from './index.ts' // 只引类型，运行时不存在

import { defineRun, UsageError } from '@ruleo/cli'

export const run = defineRun<typeof previewArguments, DeployOptions>(
  async ({ args, options, workspace }) => {
    // args.app: string；args.env: 'staging' | 'production'；args['dry-run']?: boolean
    const owner = await workspace.packageOf(args.app)
    if (owner === undefined)
      throw new UsageError(`${args.app} 不在仓库里，写一个 packages/ 下的目录。`)
    return { ok: true, text: `已部署 ${owner.name} 到 ${options.registry}（${args.env}）` }
  },
)
```

类型由声明推出，写错在编译时报：

- `context.args` 的类型从 `defineArguments` 的声明推出；`run` 指向的模块不是按这条命令的 `args` 写的，报错落在 `run` 那一行
- 插件工厂的参数是各个 `run` 要求的选项的交集；没有 `run` 用到选项时工厂不带参数
- 参数要单独声明成常量：声明和 `run` 写在同一个常量里、`run` 模块再反过来引用它，会成循环引用（TS7022）

## 上下文 {#context}

`run` 的参数，类型是 `Context<typeof 参数的声明, 选项>`：

| 上下文       | 是什么                                                                                                                                                                                                                                                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `args`       | 声明过的参数和位置参数，都按名字取；`multiple` 的命令里，几条子命令拿到的都是命令上共用的那份                                                                                                                                                                                                                                                                                      |
| `options`    | `ruleo.config.ts` 里传给这个插件的选项                                                                                                                                                                                                                                                                                                                                             |
| `cwd`        | 在哪个目录运行的                                                                                                                                                                                                                                                                                                                                                                   |
| `root`       | 仓库根目录：`ruleo.config.ts` 所在的目录                                                                                                                                                                                                                                                                                                                                           |
| `config`     | `ruleo.config.ts` 里 `plugins` 以外的设置（`template`、`scriptInfo`、`generate`），已经校验过；没有配置文件时是 `{}`                                                                                                                                                                                                                                                               |
| `mode`       | 这次运行的方式，见 [下面](#mode)                                                                                                                                                                                                                                                                                                                                                   |
| `log`        | `info` / `warn` / `debug`，写到 stderr；`debug` 只在 `--debug` 时输出；几条子命令一起执行时，每行带上自己的全名                                                                                                                                                                                                                                                                    |
| `progress`   | `progress(说明, 任务, { waiting? })`：执行任务期间在终端里显示正在做什么，返回任务的结果。联网、起子进程这类要等的步骤都包上，见 [下面](#progress)                                                                                                                                                                                                                                 |
| `env`        | 环境变量。起子进程要改其中几个时用 `{ ...env, 名字: 值 }`，不要读 `process.env`；颜色、agent、CI 看 `mode`                                                                                                                                                                                                                                                                         |
| `signal`     | Ctrl+C 或进程被终止时触发，传给子进程和请求。自己起的子进程要等它结束再返回：没结束的，ruleo 退出时会 [提醒](/cli/reference#leftover-children)                                                                                                                                                                                                                                     |
| `workspace`  | 仓库里的包，见 [下面](#workspace)                                                                                                                                                                                                                                                                                                                                                  |
| `self`       | `{ node, script }`：正在运行的这个 ruleo 和 Node 的绝对路径。要在别的时候再运行一次自己（如写进 AI 工具的 hook）时用，不能假定 `PATH` 里找得到                                                                                                                                                                                                                                     |
| `updates`    | ruleo 自己的版本：`current()` 是正在运行的版本和装在哪（全局、项目、源码），`latest()` 去查最新发布的版本（联网），`updateCommand(version)` 是别的包管理器装的时使用者要运行的更新命令，`changelog(since?)` 读随包发布的更新日志，`markSeen(since)` 记下使用者看过了，`latestTemplate({ source, ref, from })` 去查模板仓库最新的提交（联网）。检查和提示由内核做，一般的插件用不到 |
| `bugs`       | 给 `ruleo bug` 用：`records()` 是内核记下的报错（`~/.ruleo/bugs/`，已脱敏，新的在前），`environment()` 是现在的 ruleo、Node、系统和安装方式（已脱敏），`links()` 是 ruleo 自己的文档站和仓库地址（`{ homepage, issues }`，没配的是 `undefined`）。建上下文时不读任何文件，调用时才读；一般的插件用不到                                                                             |
| `terminal`   | `{ input, output }`：stdin 和 stdout 都是终端、且不是 CI 和 agent 时才有，否则是 `undefined`。自己读按键（raw mode）时用，调 `foreground` 之前要还原                                                                                                                                                                                                                               |
| `foreground` | `foreground(命令, 参数, { cwd })`：把终端交给子进程（stdio 继承），返回它的退出码，被信号结束时是 128 + 信号编号                                                                                                                                                                                                                                                                   |

上下文里没有运行工具和 git 的服务：插件自己用 `node:child_process` 调用，把 `signal` 传进去。收进上下文的标准是「内核本来就知道」或「几条子命令要共用一份结果」。

### mode {#mode}

| 字段          | 什么时候是 `true`                                      | 插件怎么用                                |
| ------------- | ------------------------------------------------------ | ----------------------------------------- |
| `json`        | 写了 `--json`                                          | 可以不算 `text`                           |
| `patch`       | 写了 `--patch`                                         | 要给出 `patch`                            |
| `debug`       | 写了 `--debug` 或设了 `RULEO_DEBUG=1`                  | `log.debug` 已经按它开关，一般不用看      |
| `interactive` | 接着终端，而且不是 CI 和 agent                         | 是 `false` 时不能提问，缺什么直接报错     |
| `agent`       | 由 agent 运行（[怎么认](./reference#agent)）           | 要人确认的操作在这时拒绝                  |
| `color`       | `text` 可以带颜色（[什么时候上色](./reference#color)） | 是 `false` 时 `text` 里一个颜色码都不能有 |

状态行内核自己上色；正文要上色的插件照下面的写法：

```ts
import { styleText } from 'node:util'

// validateStream: false：要不要上色内核已经判断过了，不让 Node 再去看 process.stdout（测试里它没接着终端）
const cyan = (text: string) =>
  mode.color ? styleText('cyan', text, { validateStream: false }) : text
```

对齐、折行按不带颜色码的文字算，颜色最后加（`src/plugins/info/layout.ts` 是这样做的）；宽度用 [`displayWidth`](#helpers)。正文里分了段（中间有空行）的，内核会在它和下一项之间也空一行。

### workspace {#workspace}

第一次调用才读，一次运行只读一次，几条子命令共用。

| 方法                   | 返回什么                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `packages()`           | 所有包，根目录排第一个，其余按目录排序；不是 monorepo 时只有根目录                                                 |
| `packageOf(file)`      | 文件属于哪个包；相对路径按仓库根目录算，不在仓库里时是 `undefined`                                                 |
| `affected()`           | [这次改动影响到哪些包](#affected)（要在 git 仓库里）                                                               |
| `scriptInfoProblems()` | `ruleo.config.ts` 的 `scriptInfo` 里对不上的包和脚本，每条第一句是改法；不让 `packages()` 失败，由用说明的命令提示 |

每个包（`WorkspacePackage`）：

| 字段           | 是什么                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------- |
| `name`         | `package.json` 的 `name`；没写时是 `dir`                                                          |
| `dir`          | 相对仓库根目录，用 `/` 分隔；根目录是 `.`                                                         |
| `path`         | 绝对路径                                                                                          |
| `manifest`     | 解析后的 `package.json`                                                                           |
| `scripts`      | `package.json` 的脚本                                                                             |
| `scriptInfo`   | 脚本名 → 说明，来自 `ruleo.config.ts` 和内置的说明；只有带说明的脚本                              |
| `dependencies` | 用 `workspace:` 依赖了哪些本地包（包名）                                                          |
| `framework`    | `'vue'`、`'react'` 或 `undefined`：看 `dependencies` / `peerDependencies`，都没有或两个都有时不猜 |

### workspace.affected() {#affected}

返回 `{ base, files, packages, all }`，规则写在 `src/core/services/affected.ts` 开头：

| 问题                      | 结论                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| 相对什么算改动            | 当前分支从主分支分叉的地方：分支上的提交、未提交的改动（暂存和未暂存）、未跟踪的文件都算             |
| 主分支怎么找              | `origin/HEAD`（远端的默认分支），其次本地和远端的 `main`、`master`；都没有时报 `AFFECTED_NO_BASE`    |
| 哪些包算受影响            | 改动的文件所在的包，加上依赖它们的包（一层一层往外）                                                 |
| 不属于任何子包的文件改了  | 所有包都算受影响（`all: true`），只有 `*.md` 例外：宁可多查，不漏查；有 turbo 时没变的包直接命中缓存 |
| 不在 git 仓库里、没有提交 | 报 `AFFECTED_NOT_GIT`                                                                                |

实测 `turbo run --affected` 的「改动」是同一个范围，但根目录文件只有 `turbo.json` 算全部（改 `.oxlintrc.json`、lockfile 只算根目录自己），所以没有直接用它；没有 turbo 的项目也要能算。

### progress {#progress}

要等一会儿的步骤用 `progress` 包上，不然看起来像卡住了：

```ts
const templates = await progress('拉取模板仓库', () => fetchTemplates(url, signal))
```

知道一共要做多少时，调用任务收到的 `report(做完几个, 一共几个)`，说明后面会多一个进度条。只报真的做完的，不知道总数就不要写：

```ts
await progress('下载模板', async (report) => {
  for (const [index, file] of files.entries()) {
    await download(file)
    report(index + 1, files.length)
  }
})
```

```
⠖ 下载模板 ━━━━━━━━━━────────── 6/12 50%
```

- 做完、抛错都会自己清掉；成功还是失败看最后的状态行，不用再报一次。没有人在看时（管道、agent、CI）只执行任务，什么都不写，插件不用判断
- `multiple` 的命令里，每条子命令内核已经给了一行，`progress` 的说明写在它后面；不写也看得到它在跑。其他命令不写 `progress` 就什么都不显示：内核不知道你什么时候要提问
- 同时有 git 经 ssh 联网的步骤不要调 `report`：ssh 可能正在终端里问密码，进度条每变一次都会整块重画，把问题擦掉
- 任务里不能提问（`terminal`），画面会叠在一起：提问放在两次 `progress` 之间。`foreground` 可以，内核会先收起来
- 任务不能是同步的（`spawnSync`、`execFileSync`）：事件循环卡住，显示不出来，Ctrl+C 也没有反应
- 还没轮到、在等别的先做完时写 `{ waiting: true }`，显示成 `·`，不转圈

`log.warn` 打过警告的，通过了状态行也是 `⚠`；退出码和 `--json` 不变。

## 结果 {#result}

```ts
interface Result {
  ok: boolean // false 时退出码 1
  issues?: Issue[] // 每条：message（第一句是改法）、file、line、rule
  data?: unknown // --json 时原样输出
  text?: string // 文字模式下的正文；不写时只有一行状态和 issues
  patch?: string // --patch 时输出的 git diff
  exitCode?: number // 设了就按它退出（0–255），不输出状态行；multiple 的命令里的子命令不能设
}
```

内核负责把 `Result` 输出成文字或 JSON、标上来源（是哪个插件的哪一项）、决定退出码。返回的形状不对（如 `text` 不是字符串）报 `PLUGIN_INVALID_RESULT`。

`exitCode` 只在三种情况用：命令把终端交给了子进程（`foreground`）、被使用者取消、本来就不该有输出（在后台运行）。

## UsageError {#usage-error}

```ts
throw new UsageError('写一个 packages/ 下的目录：web 不在仓库里。', {
  code: 'DEPLOY_UNKNOWN_APP',
  docs: 'https://wiki.example.com/deploy#apps',
})
```

| `run` 里发生了什么   | ruleo 怎么处理                                                                                        | 退出码 |
| -------------------- | ----------------------------------------------------------------------------------------------------- | ------ |
| 抛出 `UsageError`    | 原样输出 `message`（使用者能修的错）；`--json` 的 `error.code` 是写的 `code`，不写时是 `PLUGIN_USAGE` | `2`    |
| 抛出别的异常         | 算插件出错，报 `PLUGIN_CRASHED`，写明是哪个插件的哪一条，提示联系插件的维护者；`--debug` 带堆栈       | `2`    |
| 返回 `{ ok: false }` | 发现了问题，不是报错                                                                                  | `1`    |

`message` 的第一行写改法。第二个参数可以带：

| 字段                                                                                           | 作用                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code`                                                                                         | `--json` 的 `error.code`，给程序认，定了就不要改                                                                                                                                               |
| `docs`                                                                                         | 讲这个错怎么改的文档，写完整的 http(s) 地址：文字输出的最后一行是 `文档：<地址>`，`--json` 里是 `error.docs`。内置插件写 `/` 开头的站内路径，接在 ruleo 的文档站后面；外部插件写站内路径不输出 |
| `cause`                                                                                        | 原来的异常，`--debug` 时一起打印                                                                                                                                                               |
| 内核服务（`workspace`）报的错带着自己的 `code` 和改法，经 `run` 原样往外传，不用接住再包一层。 |

## 带子命令的命令 {#subcommands}

内核里只有两种命令：普通命令写 `run`；带子命令的命令写 `subcommands`，自己不带 `run`，命令行上写 `pnpm ruleo <命令> <子命令> [参数]`。带子命令的命令有两种声明，注册、解析、执行走的是同一套。

默认每次只执行一条，每条子命令有自己的参数声明，`context.args` 按它推出类型；`default` 指定只写命令名时执行哪一条（`ai`、`generate` 是这样）：

```ts
export const publishArguments = defineArguments({
  positionals: [{ name: 'app', description: '发布哪个应用', required: true }],
  options: { tag: { type: 'string', default: 'latest', description: '发布到哪个 tag' } },
})

export const release = definePlugin({
  name: 'release',
  apiVersion: 1,
  commands: {
    release: {
      description: '发布相关的操作',
      default: 'status', // pnpm ruleo release 等于 pnpm ruleo release status；不写时要求写子命令
      subcommands: {
        publish: {
          description: '发布一个应用',
          args: publishArguments,
          run: () => import('./publish.ts'), // defineRun<typeof publishArguments>(…)
        },
        status: { description: '各应用最近一次发布的版本', run: () => import('./status.ts') },
      },
    },
  },
})
```

写了 `multiple: true` 的，一次可以执行几条：不写子命令时全部执行，`pnpm ruleo audit links` 只执行写了名字的；参数写在命令上、几条共用；别的插件能往里加。`check`、`info` 就是这样声明的，汇总各插件内容的命令照这个写：

```ts
export const auditArguments = defineArguments({
  options: { strict: { type: 'boolean', description: '警告也算问题' } },
})

export const audit = definePlugin({
  name: 'audit',
  apiVersion: 1,
  commands: {
    audit: {
      description: '发布前的审查',
      multiple: true,
      args: auditArguments, // 几条共用，子命令上不能再写 args
      subcommands: {
        links: { description: '文档里的链接打得开', run: () => import('./links.ts') }, // defineRun<typeof auditArguments>(…)
        licenses: { description: '依赖的许可证', run: () => import('./licenses.ts') },
      },
    },
  },
})
```

| 约定                   | 每次只执行一条（默认）                                                                            | 一次可以执行几条（`multiple: true`）                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 不写子命令时           | 执行 `default` 那一条；没写 `default` 时报 `MISSING_SUBCOMMAND`                                   | 全部执行，不能写 `default`                                                                  |
| 参数                   | 写在子命令上，命令上不能写；写了别的子命令的参数报 `UNKNOWN_OPTION`，报错里说是谁的               | 写在命令上，子命令上不能写；不能有位置参数（位置参数是子命令的名字）                        |
| 子命令名写在哪         | 紧跟在命令名后面，中间只能有全局参数；写到参数后面时报 `OPTION_BEFORE_SUBCOMMAND`，给出改好的命令 | 命令名后面哪里都行：参数是共用的，不用先知道选了谁就能分词                                  |
| 执行                   | 和普通命令一样，可以设 `exitCode`；出错就是整个命令出错                                           | 并发执行、结果按固定的顺序给出；一条出错只算在它头上；不能设 `exitCode`，只选了一条时也一样 |
| 别的插件能不能往里加   | 不能，报 `SUBCOMMAND_TARGET_INVALID`                                                              | 能，写在插件顶层的 `subcommands` 里；和已有的重名报 `SUBCOMMAND_CONFLICT`                   |
| `subcommands` 能不能空 | 不能                                                                                              | 能写成 `{}`：子命令都由别的插件加                                                           |

两种都一样的：

| 约定     | 内容                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 命令本身 | 不能有自己的 `run`；声明写错在注册时报 `PLUGIN_INVALID`，算到插件头上                                                                                                                      |
| 子命令名 | 和命令名同样的规则；子命令下面不再分子命令                                                                                                                                                 |
| 名字     | 全名是 `命令 子命令`（中间一个空格）：`--json` 的 `name`、文字输出的状态行、日志的前缀、`--debug` 的步骤、`runCommand` 的第二个参数、报错都用它                                            |
| 写错名字 | 报 `UNKNOWN_SUBCOMMAND`，带最相近的名字，列出所有子命令                                                                                                                                    |
| `--help` | `pnpm ruleo --help` 把子命令缩进列在命令下面；`pnpm ruleo release --help` 列出子命令、不写时执行什么，别的插件加的标出来源；`pnpm ruleo release publish --help` 只有它的说明和它能用的参数 |

**往别的命令里加的子命令读共用的参数**：它拿到的 `context.args` 是那个命令的参数（`check` 的是 `--changed`）。命令在别的插件里时不能引用它的声明，把用到的那几个按原样写成类型：

```ts
// 往 check 里加的子命令：--changed 时只看这次改动影响到的包
interface CheckArguments {
  options: { changed: { type: 'boolean'; description: string } }
}

export const run = defineRun<CheckArguments>(async ({ args, workspace }) => {
  const all = await workspace.packages()
  const scope = args.changed === true ? (await workspace.affected()).packages : all
  // …只检查 scope 里的包
  return { ok: true, data: scope.map((item) => item.name) }
})
```

## 小工具 {#helpers}

内核和内置插件都在用的几个函数，行为要和内核一致的地方用它们，不要另写一份：

| 导出                           | 做什么                                                                                                                                               | 例子                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `suggestion(写的, 可选的名字)` | 名字写错时拼进报错的那半句，没有相近的是空字符串                                                                                                     | `suggestion('typechek', ['typecheck', 'lint'])` → `'，你是不是想写 typecheck'` |
| `displayWidth(text)`           | 文字在终端里占几列：中日韩文字、全角符号和 emoji 占两列。不能带颜色码                                                                                | `displayWidth('中文ab')` → `6`                                                 |
| `compareStrings(left, right)`  | 按码点比较字符串，排序结果不随机器的语言环境变                                                                                                       | `['b', 'a', 'B'].sort(compareStrings)` → `['B', 'a', 'b']`                     |
| `isRecord(value)`              | 是不是能按键取值的普通对象（数组和 `null` 不算），读 `manifest`、解析出来的 JSON 时用                                                                | `isRecord([])` → `false`                                                       |
| `findSecrets(text)`            | 找格式明确的密钥（厂商的 token、私钥、JWT、带密码的连接串），给出种类和行号；内容只能拿来比较，不能输出                                              | `findSecrets('t=ghp_…')` → `[{ kind: 'GitHub token', line: 1, text }]`         |
| `ruleoCommand()`               | 提示里让人运行的 ruleo 怎么写：装在项目里是 `pnpm ruleo`，只有全局安装时是 `ruleo`。在 `run` 里调用，声明里（模块顶层）取到的总是默认的 `pnpm ruleo` | `` `运行 ${ruleoCommand()} check` ``                                           |
| `unreachableHint(原文, 选项?)` | 联网失败是连不上时，给出报错的第一行（检查网络和 VPN）；别的失败是 `undefined`                                                                       | 见下                                                                           |

`unreachableHint` 认 git（curl、ssh）、包管理器和 Node 报错的英文原文：域名解析不了、连接被拒、超时、网络不可达、握手时连接断了；鉴权失败、地址写错、源里没有这个包都不算。插件要联网（git、包管理器）时，把它们的输出交给它，返回不是 `undefined` 就当报错的第一行，原来的说明和原文接在后面：

```ts
unreachableHint(
  "fatal: unable to access 'https://git.corp.example/x.git/': Could not resolve host: git.corp.example",
)
// → '检查网络，需要连 VPN 才能访问的先连上，再重试：连不上 git.corp.example。'
unreachableHint('Command failed: …', { isTimedOut: true, target: '团队仓库' })
// 等太久被结束的也算；原文里没有 host 时说连不上 target：'…再重试：连不上团队仓库，等了太久没有结果。'
```

返回的文字里只有 host，不带地址里的用户名和密码。

往里加要慎重：对外是 API，改了就影响外部插件。只放几个插件和内核都要用、行为又必须一致的。

## 测试入口 {#testing}

`@ruleo/cli/testing` 的两个函数都不起进程，可以直接打断点。用法的例子见 [写一个插件：测试](./plugins#testing)。

### runCommand {#run-command}

`runCommand(plugin, 名字, 选项)` 只执行一条命令或子命令的 `run`，返回 `{ result, logs }`：`result` 是 `run` 的返回值，`logs` 是 `context.log` 和 `console` 写出的每一行。

- `plugin` 是调用工厂得到的，选项随它带进来：`runCommand(deploy({ registry: '…' }), 'deploy:preview', { … })`
- 名字和命令行上一样：`命令`、`命令 子命令`；往别的命令里加的也是（`check i18n-keys`）
- `run` 抛出的异常和真实运行时一样，包成带 `code` 的报错再抛出

| 选项             | 默认                        | 是什么                                                                           |
| ---------------- | --------------------------- | -------------------------------------------------------------------------------- |
| `args`           | `{}`                        | 解析好的参数，键是声明里的名字；不再按声明校验，默认值要自己写上                 |
| `cwd`            | 当前进程的 cwd              | `context.cwd`                                                                    |
| `root`           | 和 `cwd` 相同               | `context.root`                                                                   |
| `config`         | `{}`                        | `context.config`，不经过内核的校验                                               |
| `mode`           | 都是 `false`                | 只写要打开的：`{ json: true }`                                                   |
| `env`            | 空的                        | `context.env`：不受运行测试的环境影响                                            |
| `packages`       | 从 `root` 读真实的          | 假的包列表，每个至少写 `name` 和 `dir`                                           |
| `changedFiles`   | 当作什么都没改              | 假的「这次改动的文件」（相对 `root`），和 `packages` 一起用，`affected()` 按它算 |
| `updates`        | 真实的                      | 假的 `context.updates`，只写用到的几个                                           |
| `bugs`           | 真实的（读家目录）          | 假的 `context.bugs`，只写用到的几个                                              |
| `terminal`       | 没有                        | 假的终端（一对流）；`mode.interactive` 是 `true` 时才交给 `run`，和真实运行一样  |
| `signal`、`self` | 不会触发的信号；当前的 Node | 同上下文                                                                         |

上下文里没有终端（`terminal` 是 `undefined`）；`progress` 只执行任务；`foreground` 用管道起子进程，输出记进 `logs`。

### runCli {#run-cli}

`runCli(argv, 选项)` 走完整的流程（读配置、注册、解析、执行、输出），返回 `{ exitCode, stdout, stderr }`。`argv` 是命令名和参数：`['check', 'readme', '--json']`。

| 选项             | 默认           | 是什么                                                                         |
| ---------------- | -------------- | ------------------------------------------------------------------------------ |
| `cwd`            | 当前进程的 cwd | 从这里往上找 `ruleo.config.ts`                                                 |
| `env`            | 空的           | 环境变量：不受运行测试的环境影响（CI、agent 的变量）                           |
| `terminal`       | 没有           | 测「接着终端」的情况时传一对流                                                 |
| `command`        | `pnpm ruleo`   | `ruleoCommand()` 的返回值；测只有全局安装时的提示，写 `ruleo`                  |
| `stdoutIsTTY`    | `false`        | `true` 时文字输出带颜色（`mode.color`）                                        |
| `stderrTerminal` | 没有           | `{ columns, rows }`：当作 stderr 接着这么大的终端，`stderr` 里会有运行中的显示 |
| `links`          | 都没有         | ruleo 自己的地址 `{ homepage, issues }`：文档站、仓库，和包里写没写无关        |
| `signal`、`self` | 同上           | 同上                                                                           |

## 插件可以依赖的行为 {#guarantees}

- 从加载 `ruleo.config.ts` 到执行完，`console` 里写到 stdout 的方法（`log`、`info`、`debug`、`dir`、`table` 等）都改写到 stderr，stdout 上只有内核输出的结果。管不到的：直接写 `process.stdout`、让子进程继承 stdout
- 结果输出完进程就退出，不等插件留下的定时器和连接；要收尾的事放在 `run` 返回之前
- 收到 Ctrl+C / SIGTERM 时触发 `context.signal`，最多等 1 秒，然后以 130 / 143 退出，不输出结果；等待期间再收到一次就立刻退出
- `foreground` 起的子进程运行期间不是这样：Ctrl+C 交给子进程自己处理（终端把 SIGINT 发给整个前台进程组），只发给 ruleo 的 SIGTERM 转给子进程，ruleo 等它退出；要按子进程的退出码退出就返回 `{ ok, exitCode }`
- 内核服务（`workspace`）报的错带着自己的 `code` 和改法，经 `run` 原样往外传，不算插件出错
- `run` 返回的 Promise 一直不结束而进程没有事情可做时，报 `PLUGIN_UNFINISHED`，退出码 2

改了上面任何一条，同步这一页；类型的推导由 `packages/cli/test/types.test.ts` 守着（每个 `@ts-expect-error` 下面一行必须真的报错，由 `pnpm typecheck` 检查）。
