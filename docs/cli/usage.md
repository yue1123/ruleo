# 使用 ruleo

`pnpm ruleo check` 一次跑完类型检查、lint、依赖检查、Knip 和测试，查的和 `pnpm verify` 是同一批，但结果是统一的一种格式，能输出 JSON，还能只查这次改动影响到的包。主要是给 agent 用的：改一次、跑一次、照着结果再改。

动手之前想知道项目长什么样、代码该放哪，用 [`pnpm ruleo info`](#info)。

要新建页面、组件、接口模块，用 [`pnpm ruleo generate`](#generate)，不用从头写。

另一个命令 `pnpm ruleo run` 是给人用的：搜索、运行任何一个包的脚本，见 [运行某个包的脚本](#run)。团队的 AI 规则、skill 和 MCP 用 `pnpm ruleo ai` 同步进各个 AI 工具，见 [同步团队的 AI 配置](#ai)。

::: tip 生成的项目里还没有带
`create-ruleo` 生成的项目暂时没有这个命令，要用先装 `@ruleo/cli`，见 [安装](./install#install)。下面的例子都按装在项目里写（`pnpm ruleo`）；全局安装的去掉前面的 `pnpm`，ruleo 自己输出的提示会按你的安装方式写。
:::

## 跑一次 {#check}

```sh
pnpm ruleo check
```

每项检查一行，`✓` 通过、`✗` 发现问题，还没跑完时在终端里看得到[跑到哪了](/cli/reference#progress)。下面是一个只有 `typecheck` 和 `test` 两个脚本的单包项目：

```
✓ check typecheck（check）
✓ check lint（check）
  跳过：没有包提供 lint 脚本
✓ check depcheck（check）
  跳过：没有包提供 depcheck 脚本
✓ check knip（check）
  跳过：根目录的 package.json 没有 knip 脚本
✓ check test（check）
✓ check turbo（turbo-discover）
  跳过：没有 turbo.json
```

每项检查是 `check` 的一条子命令，调用 `package.json` 里的**同名脚本**（`check lint` 跑 `lint` 脚本），项目里没有这个脚本就跳过。括号里是它来自哪个插件。

| 子命令      | 跑什么                                                              |
| ----------- | ------------------------------------------------------------------- |
| `typecheck` | 各包的 `typecheck` 脚本                                             |
| `lint`      | 各包的 `lint` 脚本                                                  |
| `depcheck`  | 各包的 `depcheck` 脚本                                              |
| `knip`      | 根目录的 `knip` 脚本（它要看所有包之间的引用，只跑一次）            |
| `test`      | 各包的 `test` 脚本                                                  |
| `turbo`     | [turbo 配置](/guide/turbo) 有没有配错；没有 `turbo.json` 的项目跳过 |

有问题时，列出是哪个包，下面是工具自己的输出：

```
✗ check typecheck（check）
  - 按下面的输出修复 根目录（my-app）的 typecheck 报错。
  根目录（my-app）：
    src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
✓ check lint（check）
  跳过：没有包提供 lint 脚本
```

一项有问题不影响其他项，都会跑完。退出码：`0` 全部通过，`1` 有检查发现问题，`2` 命令本身出错（比如参数写错）。

## 只查这次改动 {#changed}

```sh
pnpm ruleo check --changed
```

只在这次改动影响到的包里跑，改得少的时候快很多。只改了根目录的 `README.md` 时，什么都不用查：

```
✓ check typecheck（check）
  跳过：这次改动没有影响到任何包
✓ check lint（check）
  跳过：这次改动没有影响到任何包
```

「这次改动」和「影响到」是这样算的（要在 git 仓库里）：

| 问题             | 规则                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------- |
| 和什么比         | 当前分支从主分支分叉的地方。分支上已经提交的、还没提交的、还没 `git add` 的新文件都算    |
| 哪些包要查       | 改动的文件所在的包，加上依赖它们的包                                                     |
| 根目录的文件改了 | 不属于任何子包的文件（`pnpm-lock.yaml`、`turbo.json`、根目录的工具配置）改了，所有包都查 |
| 例外             | 根目录的文档（`*.md`）不算                                                               |

- 提交之后再跑，这次分支上的改动还在范围里，不会变成什么都不查
- 主分支按 `origin/HEAD`、`main`、`master` 的顺序找
- Knip 看的是整个仓库，只要有包受影响就整个跑一遍

::: info 为什么根目录的文件改了就查全部
根目录的配置说不清影响哪些包（`.oxlintrc.json` 影响所有包的 lint）。`--changed` 说通过、完整检查却失败，比多查几个包更糟。用了 Turborepo 的仓库里，没变的包直接命中缓存，多查的成本很低。详见 [架构决策：ruleo CLI](/design/decisions/ruleo-cli#revision-ruleo)。
:::

`--changed` 是为了快，不能代替完整的检查：提交前、交付前还是跑一次不带 `--changed` 的。

## 只跑某几项 {#items}

把子命令的名字写在后面，可以写一个，也可以写几个：

```sh
pnpm ruleo check lint
pnpm ruleo check typecheck lint --changed
```

名字写错时会提示相近的：

```
check 没有 typechek 这个子命令，你是不是想写 typecheck：可以写 typecheck、lint、lint:style、depcheck、knip、test、i18n、turbo，运行 pnpm ruleo check --help 查看各自做什么。
```

## 给程序读 {#json}

每个命令都可以加 `--json`，stdout 上只有一份 JSON，日志都在 stderr：

```sh
pnpm ruleo check typecheck --json
```

```json
{
  "ok": false,
  "items": [
    {
      "name": "check typecheck",
      "plugin": "check",
      "status": "issues",
      "durationMs": 610,
      "ok": false,
      "issues": [
        {
          "message": "按下面的输出修复 根目录（my-app）的 typecheck 报错。"
        }
      ],
      "data": {
        "script": "typecheck",
        "runner": "pnpm",
        "packages": [
          {
            "name": "my-app",
            "dir": ".",
            "ok": false,
            "output": "src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.\n"
          }
        ]
      },
      "text": "  根目录（my-app）：\n    src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'."
    }
  ]
}
```

`data.packages` 里是每个包跑得怎么样，失败的带上工具的输出。每个字段的含义见 [命令参考](/cli/reference#check-json)。

## 它怎么运行脚本 {#how}

```mermaid
flowchart LR
  c["pnpm ruleo check"] --> q{"根目录有<br/>turbo.json？"}
  q -->|有| t["turbo run 脚本名<br/>没变的包命中缓存"]
  t -->|turbo 没安排的包| p
  q -->|没有| p["每个包里<br/>pnpm run 脚本名"]
  t --> r["每个包：通过 / 失败<br/>和工具的输出"]
  p --> r
  class r ghHit
```

- monorepo 里，根目录的同名脚本不跑：它一般是「跑全部包」的入口。例外有两种：根目录本身就是应用（没有 turbo，根目录 `package.json` 的 `dependencies` 用 `workspace:` 依赖了子包），或者 `turbo.json` 里声明了 `//#脚本名`
- 有 turbo 但它没有安排某个包的这个脚本时（`turbo.json` 里没声明，或只给别的包声明了），那个包改用 `pnpm run`，不会漏掉
- 几项检查一个接一个跑，不同时起：每个工具自己就会用满 CPU

## 看项目的结构 {#info}

```sh
pnpm ruleo info
```

一次给出两块：项目是什么类型，代码按什么分层。下面是一个刚生成不久的 Vue 项目：

```
✓ info project（info）

  单包项目 · pnpm@10.18.1 · Node ^22.22.2 || ^24.15.0 || >=26

  包
    .  my-app  vue

  脚本
    .  dev build typecheck lint depcheck test

✓ info layers（info）

  根目录 · my-app
  vue 预设 · 源码目录 src · 配置 .dependency-cruiser.ts

  分层
    router       src/router/                               路由表
    views        src/pages/                                页面，组合组件和逻辑
    components   src/components/（还没建）                 可复用的组件，数据通过 props 传入
    composables  src/composables/ 或 src/hooks/（还没建）  组合式函数，业务逻辑
    stores       src/stores/（还没建）                     Pinia store
    api          src/api/                                  请求函数，需要时处理后端数据
    types        src/types/（还没建）                      各层共用的类型，包括接口数据
    utils        src/utils/（还没建）                      纯函数

  可以引用
    router       → views components composables stores api types utils
    views        → components composables stores api types utils
    components   → composables stores types utils
    composables  → stores api types utils
    stores       → api types utils
    api          → types utils
    types        → 不能引用其他层
    utils        → types

  其他约定
    src/main.ts
      入口文件：从它出发引用不到的文件会被报成没用的代码；只有它能加载 mocks/，而且只能在
      import.meta.env.DEV 的判断里动态 import
    src/mocks/
      接口 mock（MSW），不属于任何一层：业务代码不能引用它，msw 只在这里和测试文件里用，它自己只能
      引用 api、types、utils
    *.test.*  *.spec.*  __tests__/  src/testing/
      测试文件：不受分层规则约束，业务代码不能引用它们
    src/views/**/*.vue  src/pages/**/*.vue
      页面文件：页面目录下不在 components/ 里的 .vue 都是页面（约定式路由），只能出现在路由表里，
      不能被其他文件 import
    src/views/<名字>/components/  src/pages/<名字>/components/
      页面拆出来的组件放在页面旁边的 components/ 里，只给这一组页面用：页面目录按第一级名字分组，
      不同组之间不能互相引用
    src/composables/  src/hooks/  src/stores/  src/api/  src/types/  src/utils/
      只放 TS 逻辑：不放 .vue 文件，也不引用 .vue 组件
    src/composables/  src/hooks/
      @tanstack/vue-query 只在这里用：把 useQuery / useMutation 封装成 useXxx，组件和页面调用 useXxx
    src/api/  src/utils/http
      请求库（axios、ky 等）只能在这里用，其他地方调用 api 层封装好的请求函数
```

分层怎么读：

- **「分层」写每层放哪、放什么，「可以引用」写它能引用哪些层**，层都是从上到下排。要新写一个请求函数，看 `api` 那两行：放 `src/api/`，只能引用 types 和 utils
- **（还没建）** 的目录用到时再建。一层有两个目录名可选时（`composables/` 或 `hooks/`），项目里已经建了哪个就只列哪个，照着用
- **其他约定** 是分层以外的规矩：哪个目录只能被谁引用、页面拆出来的组件放哪。每条都有依赖检查的规则守着，放错了 `pnpm ruleo check depcheck` 会报

在终端里看是带颜色的：小标题加粗，层名和包的目录是青色，还没建的目录是黄色，说明文字暗一些。每行不超过 100 列，长的说明自己折行。接到管道、重定向到文件、由 agent 运行时是上面这样的纯文本，[什么时候上色](/cli/reference#color)见参考。

只看其中一块，把名字写在后面；加 `--json` 给程序读：

```sh
pnpm ruleo info layers
pnpm ruleo info project --json
```

monorepo 里，`info project` 列出所有的包，`info layers` 给每个配了依赖检查的包各一张表。在哪个目录运行都一样，给的是整个仓库。

::: info 分层表是从哪来的
不是 `ruleo` 里写死的一份。它加载项目里的 `.dependency-cruiser.ts`，再向项目装的 `@ruleo/depcruise-config` 要这份配置的说明，所以给出的是**实际生效**的分层：改了源码目录、[关掉了某条分层规则](/guide/depcheck/customize#rules)，表里跟着变，和 `pnpm depcheck` 实际拦的一致。项目没有配依赖检查时，这一块写「跳过」；配置是手写的（不是用 `defineConfig` 生成的）时，写明读不出分层、以那个文件为准。
:::

每个字段的含义、框架是怎么认的，见 [命令参考](/cli/reference#info)。

## 运行某个包的脚本 {#run}

```sh
pnpm ruleo run
```

在终端里打开一个列表，列出根目录和每个包 `package.json` 里的脚本（不含 `prepare`、`prepack` 这类由包管理器自动执行的）。输入几个字搜索，回车运行：

```
❯ cli t█                           28 / 81 scripts

┃ ◉  cli cwd                  typecheck    tsc -p tsconfig.json
│                             test
│                             lint:fix
│ ●  ruleo                   typecheck
│                             test
│                             turbo:check
│                             turbo:discover
│                             lint
│                             format
│                             lint:fix
│                             lint:inspect
│                             lint:inspect:all

↑↓ select  ·  ⏎ run  ·  esc exit
```

- 搜索看包名、脚本名和 [脚本说明](/cli/reference#script-descriptions)，不看命令，空格隔开的每个词都要命中：`cli t` 找到 `@ruleo/cli` 的 `typecheck` 和 `test`
- 同一个包的脚本排在一起，包名只写在第一行（去掉 `@scope/`），每个包一种颜色（由包名算出，包不超过 16 个时互不相同；终端要支持 256 色），光标的竖线也是这个颜色；当前目录所在的包排在最前，标着 `◉` 和 `cwd`，其余的组按组里最匹配的一个排
- 命中的字母加下划线，光标所在的那一行在后面显示命令
- `↑` `↓` 移动，`Esc` 或 `Ctrl+C` 取消，取消后屏幕上什么都不留

回车以后列表收起，只留下选中的那一行，接着是不用再选、直接运行它的 ruleo 命令（写进脚本、交给 agent 时照着写），和实际运行的命令：

```
❯ cli typecheck
下次直接运行：pnpm ruleo run @ruleo/cli typecheck
$ pnpm --filter @ruleo/cli run typecheck
```

知道要跑哪个时直接写包和脚本，不再提问。给脚本的参数写在 `--` 后面：

```sh
pnpm ruleo run cli test -- test/run/search.test.ts
```

```
$ pnpm --filter @ruleo/cli run test test/run/search.test.ts

> @ruleo/cli@0.0.0 test /…/packages/cli
> vitest run test/run/search.test.ts

 Test Files  1 passed (1)
      Tests  34 passed (34)
```

第一行是等价的 pnpm 命令，在仓库里哪个目录都能照着敲。从哪个目录运行效果都一样：和进到那个包的目录再 `pnpm run` 完全相同，pre / post 钩子照跑，退出码就是脚本的退出码。

| 写法                                    | 作用                               |
| --------------------------------------- | ---------------------------------- |
| `pnpm ruleo run`                        | 打开列表                           |
| `pnpm ruleo run vue`                    | 打开列表，搜索框里预先填好 `vue`   |
| `pnpm ruleo run <包> <脚本> [-- 参数…]` | 直接运行                           |
| `pnpm ruleo run -`（或 `_`）            | 再运行一次上一次运行的脚本         |
| `pnpm ruleo run --json`                 | 列出全部脚本，写了包就只列这个包的 |

每次运行脚本（直接写的、从列表里选的都算）都记下来，`pnpm ruleo run -` 再运行一次，参数也和上次一样；后面写了参数（`pnpm ruleo run - -- --watch`）就换成这次的。每个仓库记各自的上一次，失败了、按 `Ctrl+C` 停下的也记。

常见的脚本（`dev`、`build`、`lint`、`verify` 等）自带说明，列表里直接显示。项目自己的脚本，或者想换个说法，在 `ruleo.config.ts` 的 `scriptInfo` 里写。通用的写在 `common`，针对某个包的写在 `packages`：

```ts
import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  scriptInfo: {
    common: { mock: '启动接口 mock' },
    packages: { '@ruleo/docs': { dev: '启动文档站' } },
  },
})
```

有说明的脚本，每行在脚本名后面显示说明，搜索时也能按说明里的字找（`启动`），只命中说明的排在命中名字的后面。写法见 [参考：脚本说明](/cli/reference#script-descriptions)。

`<包>` 可以写包名（`@ruleo/cli`）、去掉 scope 的短名（`cli`，只有一个包叫这个名字时）、相对仓库根目录的目录（`packages/cli`）或 `.`（根目录）。

没有终端（CI、agent、管道）时不打开列表，没写全包和脚本就报错：

```
写上脚本名：pnpm ruleo run frame <脚本>，@ruleo/frame 的脚本有 build、prepack、typecheck、lint、lint:fix、test。
```

::: info 为什么在包目录里起 pnpm run，而不是 pnpm --filter
实测 `pnpm --filter` 会多出 `npm_config_recursive=true`，`INIT_CWD` 也随起始目录变；进到包目录再 `pnpm run`，从哪里起都和手动 `cd` 过去一样。按 `Ctrl+C` 时由脚本自己收尾，ruleo 等它退出再退出。详见 [架构决策：ruleo CLI](/design/decisions/ruleo-cli#revision-run)。
:::

## 升级依赖 {#deps}

先看有哪些可以升，这一步不改文件：

```sh
pnpm ruleo deps
```

```
✓ deps list（deps）
可以直接升 · 几个包共用（2）
  eslint  ^10.14.0  →  ^10.17.0  14 个包
  vue      ^3.5.44  →   ^3.5.48  3 个包

可以直接升 · 各个包（2）
├── ruleo
│   └── knip  ^6.53.0  →  ^6.57.0
└── @ruleo/playground-vue
    └── msw    ^3.0.7  →  ^3.0.13

大版本，升之前看 changelog · 几个包共用（1）
  jsdom  ^30.1.3  →  ^31.3.0  4 个包

暂时不能升 · 几个包共用（1）
  typescript  ~6.0.3  →  ~7.1.2  @typescript-eslint/eslint-plugin 8.76.0 要求 typescript >=4.8.4 <6.1.0
```

（节选自在本仓库运行的结果。终端里新版本变了的部分有颜色：红色是大版本，青色是次版本，绿色是修订号。）然后升级，三种写法选一种：

```sh
pnpm ruleo deps update              # 在终端里选，不跨大版本的已经勾上
pnpm ruleo deps update vue vite     # 升写明的到最新，会跨大版本；可以用 * 匹配："@vue/*"
pnpm ruleo deps update vue --minor  # 只升到现在的大版本里最新的
pnpm ruleo deps update --minor      # 全部不跨大版本的；--all 连大版本一起升
```

它改好版本，再运行 `pnpm install`。安装失败时，改过的文件和 lockfile 都还原。版本写在 catalog 里的改 catalog，各包里的 `catalog:` 不动。想先看改动，加 `--patch` 输出 git diff，不写文件。升完跑一遍 `pnpm ruleo check`。

### 把共用的版本提取到 catalog {#deps-catalog}

A、B、C 三个包都写了 `"vue": "^3.5.44"`，升级时要改三处，漏一处就会装两份。提取到 [catalog](https://pnpm.io/catalogs) 以后版本只写一处：

```sh
pnpm ruleo deps catalog vue
```

```yaml
# pnpm-workspace.yaml
catalog:
  vue: ^3.5.44
```

```json
// 三个包的 package.json
"vue": "catalog:"
```

不写名字时在终端里选，两个以上的包在用的都列出来；`--all` 提取全部版本一致的。

几个包写的版本不一样时默认不动，因为统一以后有的包会换版本。确定要统一时加 `--highest`，用最高的那个：

```sh
pnpm ruleo deps catalog semver --highest
```

::: tip 提交时要人确认
`pnpm-workspace.yaml` 是关键配置：agent 提取或升级 catalog 以后，提交会被 [`risky-paths`](/reference/git-hooks/rules#risky-paths) 拦下，由你看过再同意。
:::

## 用生成器写代码 {#generate}

```sh
pnpm ruleo generate new page orders/index --set title=订单
```

```
✓ generate new（generate）

  新建  src/pages/orders/index.vue

  接着运行 pnpm ruleo check --changed，检查生成的文件。
```

页面、组件、接口模块这类常用代码不用从头写：放哪个目录、叫什么、里面怎么写，都由模板仓库里的生成器决定。先看有哪些生成器、每个怎么用（只写 `pnpm ruleo generate` 也一样）：

```
$ pnpm ruleo generate list
✓ generate list（generate）

  生成器来自 git@git.example.com:web/templates.git#v1.2.0

  page  新建一个页面（约定式路由，src/pages/ 下）
    用法  pnpm ruleo generate new page 'users/[id]' --set title=<值>
    名字  页面路径，相对 src/pages/，不带扩展名
    写到  目标包的目录，按包的框架选 vue 版本
    选项  --set title=<值>            页面标题（必填）
          --set layout=default|blank  页面布局（默认 default）
  ……
```

agent 用 `pnpm ruleo generate list --json` 拿到同一份内容：名字的写法和例子、每个选项的可选值，照着填，不用猜。名字写错时，报错的第一句就是改法：

```
换一个名字：OrderCard 不符合写法 [a-z0-9/-]+/[A-Z][A-Za-z0-9]*。生成器 component 的名字是页面目录/组件名，组件名大驼峰，如 users/UserCard。
```

它只新建文件，从不覆盖：再运行一次同样的命令，显示「已存在且相同」。文件已经被改过时算冲突，一个文件都不写：

```
✗ generate new（generate）
  - src/pages/orders/index.vue  换一个名字，或先删掉、挪走这个文件：它已经存在，内容和要生成的不一样。

  有冲突，这次一个文件都没写。
```

想先看会生成什么，加 `--patch`：不写文件，输出 git diff。

### 配置模板仓库 {#generate-source}

用 `pnpm create @ruleo`（或 `pnpm ruleo create`）创建的项目不用配置：创建时在 `ruleo.config.ts` 的 `template` 里写上了模板仓库和 ref，`ruleo generate` 没有别的配置时就从那里拉。要换一个仓库或固定版本，在项目根目录的 `ruleo.config.ts` 里写从哪个仓库、哪个版本拉取生成器：

```ts
import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  generate: { source: 'git@git.example.com:web/templates.git', ref: 'v1.2.0' },
})
```

`ref` 写成 tag 或 commit，同一个项目每次生成的结果才一样。项目有自己的命名习惯时，在 `generate.names` 里按生成器加规则（只能比模板仓库更严），写法见 [参考：来源和名字规则](/cli/reference#generate-config)。

还没有模板仓库时，用 `ruleo templates init <目录>` 建一个，里面带着页面、组件、hook 三个生成器，见 [新建自己的模板仓库](/guide/create/templates#init)。往已有的模板仓库里加生成器，在它的根目录加 `generators.json` 和模板文件，格式见 [参考：generators.json](/cli/reference#generators-json)。调试时用 `--source ../templates` 读本地目录，不用先提交。

::: info 为什么只新建文件，不改已有的
修改已有文件要先找到插入的位置，文件被改过以后就可能找不到或插错，而且不容易发现。只新建文件，结果只有「写好了」和「一个都没写」两种，agent 重试也不会出错。Vue 项目用约定式路由，新建页面不用再去改路由表。详见 [架构决策：ruleo CLI](/design/decisions/ruleo-cli#revision-generate)。
:::

## 同步团队的 AI 配置 {#ai}

团队的规则、skill、MCP 服务和 hook 放在一个单独的 git 仓库里，`ruleo ai` 把它们按每个 AI 工具的格式写进这些工具读的位置：Claude Code、Cursor、GitHub Copilot、Codex、Antigravity。写一份规则，每个人用什么工具都拿得到。

团队仓库长这样：

```
rules/commit.md               提交信息用 Conventional Commits。
rules/style.md                frontmatter 里写 paths: ['src/**/*.ts']，只对这些文件生效
skills/deploy/SKILL.md        一个 skill
mcp/mcp.json                  { "servers": [{ "name": "docs", "command": "npx", "args": ["-y", "docs-mcp"] }] }
```

在项目里接入一次：

```sh
pnpm ruleo ai init git@example.com:team/ai.git
```

```
✓ ai init（ai）
项目 /…/app（--scope workspace）
  团队仓库 git@example.com:team/ai.git @ e75faf2
  工具 Claude Code、Cursor、Codex

接入了。运行 pnpm ruleo ai pull 把团队的内容写进上面这些工具。
```

「工具」一行是机器上装了的（家目录里有 `~/.claude`、`~/.cursor` 这些目录），没装的不写。团队仓库要连 VPN 才能访问的，没连上时会怎样、分流时名单里放什么，见 [私有源和仓库要连 VPN 时](./install#vpn)。然后同步：

```sh
pnpm ruleo ai pull
```

```
✓ ai pull（ai）
项目 /…/app（--scope workspace）
  团队仓库 git@example.com:team/ai.git @ e75faf2
  工具 Claude Code、Cursor、Codex
  新增 .claude/rules/commit.md
  新增 .claude/rules/style.md
  新增 .claude/skills/deploy/SKILL.md
  新增 .cursor/rules/commit.mdc
  新增 .cursor/rules/style.mdc
  新增 .agents/skills/deploy/SKILL.md
  新增 .codex/config.toml docs
  新增 .cursor/mcp.json docs
  新增 .mcp.json docs
  新增 AGENTS.md 里的团队规则
  改了 10 处
```

同一份 `style.md`，Claude Code 拿到的是原文，Cursor 拿到的是 `globs: "src/**/*.ts"` 的 `.mdc`；Codex 没有规则目录，规则写进 `AGENTS.md` 里一段有标记的区域。写进项目的文件都列进了 `.git/info/exclude`，`git status` 里看不到。

团队仓库更新以后再 `pull` 一次。你自己改过的文件不会被覆盖，项目里本来就有的同名文件也不会（哪怕内容恰好一样）：

```
✓ ai pull（ai）
  - .claude/rules/commit.md  要用团队的版本就删掉这个文件后重新运行 pnpm ruleo ai pull（或加 --force）：你改过它，ruleo 没有覆盖。
项目 /…/app（--scope workspace）
  …
  已经是最新的（9 处）
```

| 写法                                                    | 作用                                                |
| ------------------------------------------------------- | --------------------------------------------------- |
| `pnpm ruleo ai`                                         | 不拉取，看还差什么（同 `status`）；有差别时退出码 1 |
| `pnpm ruleo ai pull --dry-run`                          | 拉取，列出会改什么，不写文件                        |
| `pnpm ruleo ai init <仓库> --scope user`                | 写进家目录，所有项目都生效                          |
| `pnpm ruleo ai init <仓库> --tool claude --tool cursor` | 只给这几个工具同步                                  |
| `pnpm ruleo ai uninstall`                               | 撤回 ruleo 写过的内容；在终端里勾选卸载哪几个工具的 |
| `pnpm ruleo ai uninstall --tool cursor`                 | 只撤 Cursor 的；`install --tool cursor` 加回来      |
| `pnpm ruleo ai pin v1.2.0`                              | 固定在团队仓库的某个版本，`unpin` 解除              |

MCP 服务要用密钥时写 `${变量}`，`env` 里用同一个名字：`"env": { "DOCS_TOKEN": "${DOCS_TOKEN}" }`。Codex 不展开变量，只能按原名传过去；名字不一样时 `pull` 会警告是哪一处。Codex 和 Antigravity 不支持 SSE，`"transport": "sse"` 的服务不写给它们，也会警告。见 [团队仓库的布局](/cli/reference#ai-team)。

### 只拿自己角色的内容 {#ai-role}

团队仓库的 `roles/<角色>/` 下可以再放一套 `rules/`、`skills/`、`mcp/`、`hooks/`，只给选了这个角色的人，根目录的给所有人：

```sh
pnpm ruleo ai role web   # 可以写几个；不写时列出选了哪些、还可以选哪些
pnpm ruleo ai pull
```

### 会执行命令的 hook 和 skill：看过再同意 {#ai-hook}

hook 会在你的机器上执行命令，所以第一次 `pull` 不写它，只提示：

```
✓ ai pull（ai）
  - .cursor/hooks.json  运行 pnpm ruleo ai approve guard 看过内容再同意：团队的 hook guard 你还没有同意。
```

在终端里运行 `pnpm ruleo ai approve`，看它什么时候运行、执行什么，同意以后再 `pull`。团队改了 hook 的命令或脚本，要重新同意，在那之前用的还是你同意过的版本。hook 怎么写见 [参考：hooks](/cli/reference#ai-hooks)。

skill 里也可以写会自动执行的东西，比如 Claude Code 的 `SKILL.md` 正文里的 `` !`命令` ``。这样的 skill 一样要先 `approve`（名字写成 `skill:deploy`），别的 skill 照常同步。哪些写法算，见 [参考：会自动执行的 skill](/cli/reference#ai-skills)。

### 会话开始时自动同步 {#ai-auto}

```sh
pnpm ruleo ai auto-sync on
```

```
在 Codex 里运行 /hooks 信任新的 hook：Codex 不运行没信任过的，内容变了也要重新信任。
✓ ai auto-sync（ai）
项目 /…/app（--scope workspace）
  团队仓库 git@example.com:team/ai.git @ 54020fc
  工具 Claude Code、Cursor、Codex
  自动同步 Claude Code、Cursor、Codex
  角色 web
  新增 .claude/settings.local.json 里的自动同步
  新增 .codex/hooks.json 里的自动同步
  新增 .cursor/hooks.json 里的自动同步
  改了 3 处
```

以后每次打开这些工具的新会话，后台会拉一次团队仓库，10 分钟内不重复。它不拖慢会话，断网也不影响；做了什么写在 `~/.ruleo/ai/auto-sync.log` 里。`auto-sync off` 关掉。

### 把改动推回团队 {#ai-push}

在工具里直接改规则，觉得对大家都有用，就推回去：

```sh
pnpm ruleo ai push                            # 改过的规则和 skill
pnpm ruleo ai push .claude/skills/review      # 新建的要写出来
```

它把改动还原成团队仓库的写法，和团队最新的内容合并，列出 diff 让你确认，然后推成一个新分支：

```
推到 git@github.com:team/ai.git 的新分支，合并到 main：
  更新 rules/style.md（.cursor/rules/style.mdc）

推好了：分支 ruleo/20261216-c2954760
打开这个链接建合并请求：https://github.com/team/ai/compare/main...ruleo%2F20261216-c2954760?expand=1
合并以后运行 pnpm ruleo ai pull，你改过的就和团队的一样了。
```

推之前会找密钥，找到就拒绝。`AGENTS.md` 里的规则、MCP 和 hook 是转换过的，推不回去，到团队仓库里改。

每个工具写到哪、规则怎么转换、冲突怎么处理，见 [参考：ai](/cli/reference#ai)。

::: info 为什么团队仓库和项目分开、生成的文件不提交
照 [teamai-cli](https://github.com/Tencent/teamai-cli) 的做法：团队的约定跨很多项目，放在一个仓库里由团队评审；每个人机器上的工具不一样，生成的文件按人、按机器变，提交进项目只会互相覆盖。所以 ruleo 只改自己写过的东西，用账本认归属，写进项目的文件放进 `.git/info/exclude`。见架构决策：[新增 ai](/design/decisions/ruleo-cli#revision-ai)、[hook、自动同步和推回](/design/decisions/ruleo-cli#revision-ai-team)。
:::

## 加自己的检查 {#plugins}

团队自己的检查可以写成插件，加进 `check`，和内置的检查一起跑、一起汇总，也能用 `pnpm ruleo check <名字>` 单独跑。在项目根目录的 `ruleo.config.ts` 里注册：

```ts
import { defineConfig } from '@ruleo/cli'

import { team } from './scripts/ruleo/team/index.ts'

export default defineConfig({ plugins: [team()] })
```

`info` 也一样：团队有自己的约定要告诉 agent（多语言文案放哪、接口文档在哪），插件往 `info` 里加一块，输出里标着它来自哪个插件。插件还可以加全新的命令。

插件只能新增，不能替换、关掉内置的命令和检查。从头写一个见 [写一个插件](./plugins)。

## 下一步 {#next}

- 每个命令的参数、输出和报错：[命令参考](./reference)
- 更新 ruleo、卸载它：[安装、卸载和更新](./install)
- 每项检查在什么时候运行：[日常开发流程](/guide/workflow)
