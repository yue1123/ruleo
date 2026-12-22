# 写一个插件

团队自己的命令和检查写成插件，在 `ruleo.config.ts` 里注册，就和内置的命令一样用：有 `--help`、`--json`，报错格式相同。这一页从零写一个插件 `team`，加一条命令和一项检查：

```
$ pnpm ruleo owner packages/ui/src/button.ts
✓ owner（team）
  @my/ui

$ pnpm ruleo check readme
✗ check readme（team）
  - packages/utils/package.json  在 packages/utils/ 下加一个 README.md：@my/utils 还没有说明。
```

| 插件能做的                                          | 插件不能做的                               |
| --------------------------------------------------- | ------------------------------------------ |
| 新增命令，命令下面可以带子命令                      | 替换、删除、关闭内置的命令和子命令         |
| 往 `check`、`info` 里加子命令，和内置的一起跑、汇总 | 拿到内置检查的结果去改                     |
| 接收 `ruleo.config.ts` 里传的选项                    | 改输出格式、参数解析、退出码这些内核管的事 |

::: warning 插件 API 是实验性的
1.0 之前可能有不兼容的改动。现在只测过项目里的本地 `.ts` 插件；发布成 npm 包的插件还没有端到端的用例，见 [实施方案：阶段 5](./roadmap#phase-5)。
:::

## 三个文件 {#files}

一个插件至少三处：声明、执行、注册。放在哪个目录都行，下面放在 `scripts/ruleo/team/`。

```
ruleo.config.ts               注册插件
scripts/ruleo/team/
  index.ts                   声明：有哪些命令、各自的参数
  owner.ts                   命令 owner 的 run
  readme.ts                  子命令 check readme 的 run
```

**声明**只写「有什么」，不写「怎么做」：

```ts
// scripts/ruleo/team/index.ts
import { definePlugin, defineArguments } from '@ruleo/cli'

export interface TeamOptions {
  /** 找不到包时归谁 */
  fallback: string
}

// 参数单独写成一个常量：声明引用它，run 模块引用它的类型
export const ownerArguments = defineArguments({
  positionals: [{ name: 'file', description: '要查的文件', required: true }],
  options: {
    format: {
      type: 'string',
      choices: ['name', 'dir'],
      default: 'name',
      description: '输出包名还是目录',
    },
  },
})

export const team = definePlugin({
  name: 'team',
  apiVersion: 1,
  // 新增的命令
  commands: {
    owner: {
      description: '查一个文件属于哪个包',
      args: ownerArguments,
      run: () => import('./owner.ts'), // 执行到时才加载
    },
  },
  // 往别的命令里加的子命令：第一层是命令名，第二层是子命令名
  subcommands: {
    check: {
      readme: { description: '每个包都有 README.md', run: () => import('./readme.ts') },
    },
  },
})
```

**执行**在 `run` 指向的模块里，导出一个叫 `run` 的函数。它拿到 [上下文](./plugin-api#context)，返回 [结果](./plugin-api#result)，不自己打印：

```ts
// scripts/ruleo/team/owner.ts
import type { TeamOptions, ownerArguments } from './index.ts' // 只引类型

import { defineRun, UsageError } from '@ruleo/cli'

export const run = defineRun<typeof ownerArguments, TeamOptions>(
  async ({ args, options, workspace }) => {
    // args.file: string；args.format: 'name' | 'dir'
    const owner = await workspace.packageOf(args.file)
    if (owner === undefined) {
      throw new UsageError(
        `写一个仓库里的文件：${args.file} 不在仓库里，这类文件归 ${options.fallback}。`,
        { code: 'TEAM_OUTSIDE' },
      )
    }
    return {
      ok: true,
      data: { name: owner.name, dir: owner.dir },
      text: `  ${args.format === 'dir' ? owner.dir : owner.name}`,
    }
  },
)
```

**注册**在项目根目录的 `ruleo.config.ts`。`definePlugin` 返回的是一个工厂，调用时传选项：

```ts
// ruleo.config.ts
import { defineConfig } from '@ruleo/cli'

import { team } from './scripts/ruleo/team/index.ts'

export default defineConfig({ plugins: [team({ fallback: '平台组' })] })
```

注册完，`pnpm ruleo --help` 里就有了，括号里是它来自哪个插件：

```
    check turbo       turbo 里声明的任务，配置和脚本实际做的事对得上（turbo-discover）
    check readme      每个包都有 README.md（team）
  …
  owner               查一个文件属于哪个包（team）
```

::: info 为什么声明和 run 要分成两个文件
每次运行 ruleo 都要加载所有插件的入口，才知道有哪些命令。入口里只有声明，加载就很快；`run` 用到的重依赖（解析器、请求库）等执行到这一条才 `import`。所以入口文件的顶层不要 import 只有 `run` 才用得到的东西。
:::

## 参数 {#arguments}

参数用 `defineArguments` 声明，帮助、校验和 `args` 的类型都从它来，不用自己解析 `argv`：

```
$ pnpm ruleo owner --help
用法：pnpm ruleo owner <file> [--format <值>] [--json] [--patch] [--debug]

查一个文件属于哪个包（team）

位置参数：
  <file>              要查的文件

参数：
  --format <值>       输出包名还是目录（可选值：name、dir；默认 name）
```

- 写错的参数（不认识、缺必填、值不在 `choices` 里）由 ruleo 报错，`run` 不会被调用
- `args` 按名字取：`args.file`、`args.format`。写了 `required`、`default` 的一定有值，其他的可能是 `undefined`
- 每种写法见 [插件 API：参数的声明](./plugin-api#arguments)

## 返回结果 {#result}

`run` 只返回数据，输出成文字还是 JSON、退出码是几，由 ruleo 决定：

| 字段     | 用在哪                                                                   |
| -------- | ------------------------------------------------------------------------ |
| `ok`     | `false` 时状态是 `✗`，退出码 `1`                                         |
| `issues` | 发现的问题，每条的 `message` 第一句写改法；可以带 `file`、`line`、`rule` |
| `text`   | 文字输出里状态行下面的正文                                               |
| `data`   | `--json` 时原样输出，给程序读                                            |
| `patch`  | `--patch` 时输出的 git diff                                              |

同一条命令加 `--json`：

```
$ pnpm ruleo owner packages/ui/src/button.ts --format dir --json
{
  "ok": true,
  "items": [
    {
      "name": "owner",
      "plugin": "team",
      "status": "ok",
      "durationMs": 3,
      "ok": true,
      "data": {
        "name": "@my/ui",
        "dir": "packages/ui"
      },
      "text": "  packages/ui"
    }
  ]
}
```

`run` 里的 `console.log` 不会混进 stdout：ruleo 把它们改写到 stderr。要给人看的过程信息用上下文的 `log.info`、`log.warn`。

## 报错 {#errors}

使用者自己能修的错（参数给得不对、缺了某个文件）抛 `UsageError`，第一句写改法。ruleo 原样输出它，退出码 `2`：

```
$ pnpm ruleo owner /etc/hosts
写一个仓库里的文件：/etc/hosts 不在仓库里，这类文件归 平台组。

$ pnpm ruleo owner /etc/hosts --json
{
  "ok": false,
  "error": {
    "code": "TEAM_OUTSIDE",
    "kind": "usage",
    "message": "写一个仓库里的文件：/etc/hosts 不在仓库里，这类文件归 平台组。"
  }
}
```

`code` 给程序认，定了就不要改；不写时是 `PLUGIN_USAGE`。有讲怎么改的文档（团队的 wiki、插件的 README）时写在 `docs` 里，要完整的地址：

```ts
throw new UsageError('写一个仓库里的文件：…', {
  code: 'TEAM_OUTSIDE',
  docs: 'https://wiki.example.com/owners',
})
```

它出现在报错的最后一行（`文档：https://wiki.example.com/owners`）和 `--json` 的 `error.docs` 里，第一行还是改法。

抛出别的异常算插件自己出错，第二行告诉使用者该找插件的维护者（不会让人去给 ruleo 提 issue）：

```
插件「team」的 owner 出错了，修复插件或从 ruleo.config.ts 里去掉它：boom
这是插件「team」出的错，请联系它的维护者。
```

`--json` 里是 `error.report: { "to": "plugin", "plugin": "team" }`。插件里没 `await` 的 Promise 出错、`run` 一直不结束，也算到插件头上。

「发现了问题」不是报错：检查没通过时返回 `{ ok: false, issues }`，不要抛异常。

## 往 check 里加一项检查 {#check}

`check` 的子命令一起跑、一起汇总。加进去的检查不用自己的参数，读 `check` 共用的那份（`--changed`）：

```ts
// scripts/ruleo/team/readme.ts
import { existsSync } from 'node:fs'
import path from 'node:path'

import { defineRun } from '@ruleo/cli'

/** check 的参数由几条子命令共用：用到哪个，就把哪个按原样写成类型 */
interface CheckArguments {
  options: { changed: { type: 'boolean'; description: string } }
}

export const run = defineRun<CheckArguments>(async ({ args, workspace }) => {
  // --changed 时只看这次改动影响到的包
  const scope =
    args.changed === true ? (await workspace.affected()).packages : await workspace.packages()
  const missing = scope.filter(
    (item) => item.dir !== '.' && !existsSync(path.join(item.path, 'README.md')),
  )
  return {
    ok: missing.length === 0,
    issues: missing.map((item) => ({
      message: `在 ${item.dir}/ 下加一个 README.md：${item.name} 还没有说明。`,
      file: `${item.dir}/package.json`,
    })),
    data: { checked: scope.length, missing: missing.map((item) => item.name) },
  }
})
```

```
$ pnpm ruleo check readme
✗ check readme（team）
  - packages/utils/package.json  在 packages/utils/ 下加一个 README.md：@my/utils 还没有说明。
```

- 不写名字的 `pnpm ruleo check` 会把它和内置的检查一起跑；`pnpm ruleo check readme lint` 只跑写了名字的
- 它出错只算在它自己头上，其他检查照常给出结果
- 往 `info` 里加一块是同样的写法（`subcommands: { info: { … } }`），用 `text` 给人看、`data` 给 agent 读

## 要等的步骤、提问、起子进程 {#long}

上下文里有几样东西管这些事，完整的见 [插件 API：上下文](./plugin-api#context)：

| 要做的事                   | 用什么                                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 联网、起子进程，要等一会儿 | `progress('拉取模板仓库', () => fetch(…))`：终端里显示正在做什么；知道总数时在任务里调 `report(做完几个, 一共几个)`，多一个进度条 |
| 起子进程                   | 自己用 `node:child_process`，把 `signal` 传进去，环境变量用 `env`                                                                 |
| 把终端交给子进程           | `foreground(命令, 参数, { cwd })`，返回它的退出码                                                                                 |
| 向使用者提问               | 先看 `mode.interactive`；是 `false`（CI、agent、管道）时不能问，缺什么直接报错                                                    |
| 输出带颜色                 | 先看 `mode.color`；是 `false` 时一个颜色码都不能有                                                                                |

## 调试 {#debug}

加 `--debug` 看 ruleo 走到了哪一步、每步花了多久，报错带堆栈：

```
$ pnpm ruleo owner packages/ui/src/button.ts --debug
[ruleo     0.2ms] 进到内核，进程已经运行 43.0ms；cwd /…/my-app
[ruleo     1.7ms] 配置 /…/my-app/ruleo.config.ts
[ruleo     2.4ms] 注册了 9 个插件、10 条命令
[ruleo     2.8ms] 命令 owner，仓库根目录 /…/my-app
[ruleo     3.3ms] 加载 owner 的模块（0.3ms）
[ruleo     6.2ms] 执行 owner（2.9ms）
✓ owner（team）
  @my/ui
```

声明写错在注册时就报，第一句是改法。这时所有命令都跑不了（`create`、`self-update`、`changelog` 不依赖项目配置，只警告）：

| 报错                                                                                                     | 原因                                                |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `插件「team」的命令 Owner：命令名只能用小写字母、数字和 -，以字母开头，用 : 分段（如 deploy:preview）。` | 名字不合规则                                        |
| `给插件「team」的命令 run 换个名字：ruleo 的内置命令已经叫这个名字。`                                     | 和内置命令的名字或别名重名                          |
| `给插件「team」的子命令 check lint 换个名字：ruleo 的内置子命令已经叫这个名字。`                          | 往内置命令里加的子命令重名                          |
| `修正 /…/ruleo.config.ts 里的错误后重试：Cannot find package '@ruleo/cli' …`                               | 项目里没装 `@ruleo/cli`，见 [安装](./install#global) |

全部的 code 见 [命令参考：报错](./reference#errors)。

## 测试 {#testing}

`@ruleo/cli/testing` 提供两个函数，都在当前进程里跑，不起 ruleo 的进程，可以直接打断点：

| 函数         | 测什么                                         | 怎么用                                           |
| ------------ | ---------------------------------------------- | ------------------------------------------------ |
| `runCommand` | 一条命令或子命令的 `run`，上下文是假的         | 传解析好的参数、假的包列表，拿到 `run` 的返回值  |
| `runCli`     | 整条命令行：读配置、注册、解析参数、执行、输出 | 传 `argv` 和项目目录，拿到退出码、stdout、stderr |

```ts
// scripts/ruleo/team/owner.test.ts
import { runCommand } from '@ruleo/cli/testing'
import { it, expect } from 'vitest'

import { team } from './index.ts'

const plugin = team({ fallback: '平台组' })
const packages = [
  { name: 'my-app', dir: '.' },
  { name: '@my/ui', dir: 'packages/ui' },
]

it('给出文件所在的包', async () => {
  const { result } = await runCommand(plugin, 'owner', {
    args: { file: 'packages/ui/src/button.ts', format: 'name' },
    packages,
  })
  expect(result).toEqual({
    ok: true,
    data: { name: '@my/ui', dir: 'packages/ui' },
    text: '  @my/ui',
  })
})

it('不在仓库里的文件：报 TEAM_OUTSIDE', async () => {
  const run = runCommand(plugin, 'owner', {
    args: { file: '/etc/hosts', format: 'name' },
    packages,
  })
  await expect(run).rejects.toMatchObject({ code: 'TEAM_OUTSIDE' })
})
```

- 名字和命令行上一样：`'owner'`、`'check readme'`
- `args` 是解析好的值，不再按声明校验，默认值要自己写上
- 写了 `packages` 就不读磁盘；再写 `changedFiles`，`workspace.affected()` 按它算影响到的包，不碰 git
- 每个选项见 [插件 API：测试入口](./plugin-api#testing)

## 写的时候要守的规矩 {#rules}

- **相对导入带 `.ts` 后缀，只用可擦除的语法**：`ruleo.config.ts` 和本地插件由 Node 原生的类型擦除直接运行，不能用 `enum`、`namespace`、构造函数的参数属性
- **类型错误要靠类型检查发现**：运行时只擦除类型，`run` 和声明对不上不会报。把 `ruleo.config.ts` 和插件目录放进一个 Node 环境的 tsconfig 的 `include`（生成的项目里是 `tsconfig.node.json`）
- **不读 `process.env`、不写 `process.stdout`**：环境变量用上下文的 `env`，结果放进返回值。这样 `--json` 才干净，测试里给的环境变量才管用
- **报错和问题的第一句写改法**：读的人（和 agent）照着第一句就能动手
- **`run` 返回之前把事情做完**：结果输出完进程就退出，不等插件留下的定时器和连接

## 下一步 {#next}

- 上下文里每样东西、`@ruleo/cli` 导出的每个函数：[插件 API](./plugin-api)
- 带子命令的命令（`pnpm ruleo release publish`）怎么声明：[插件 API：带子命令的命令](./plugin-api#subcommands)
- 内置插件就是照同一套 API 写的，可以对照着看：`packages/cli/src/plugins/`
