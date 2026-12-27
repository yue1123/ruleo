# ruleo CLI：常用功能收进一个命令，内置功能也用插件实现

- 状态：试验中
- 日期：2026-12-12（2026-12-13 修订：命令改名为 `ruleo`，`check` 和 `turbo-discover` 落地；2026-12-14 修订：`info` 落地，文字输出加颜色；新增 `run`；2026-12-15 修订：命令可以带子命令，新增 `ai`；2026-12-16 修订：新增 `generate`，之后拆成 `list` / `new` 两条子命令；`check`、`info` 的单项并进子命令；`ai` 加上按工具卸载、固定版本、角色、hooks、自动同步和推回，会自动执行的 skill 也要先同意；2026-12-17 修订：检查新版本、`self-update` 和更新日志；运行中显示状态；2026-12-21 修订：命令和子命令可以有别名，新增 `i18n`；2026-12-22 修订：全局的 ruleo 交给项目里装的那一份，退出时提醒留下的子进程；新增 `deps`）

## 背景

项目里常用的功能分散在各处：`pnpm verify` 跑六个工具、`turbo-discover` 是单独的包、lint 规则的说明在文档站、`AGENTS.md` 在创建项目时复制一份后就和共享包脱节。代码主要由 agent 来写，它不知道这些工具在哪、什么时候该用，读到的报错也是六种格式。

[CLI 与 skill](./cli-skills) 提议过把检查命令收进一个 CLI，但没定 CLI 的形态。这篇定下来：CLI 叫什么、收哪些功能、给 agent 用要满足什么约定，以及团队怎么在项目里加自己的命令。

## 决策

### 一个 CLI：`@ruleo/cli`，命令 `ruleo`

- 包名 `@ruleo/cli`，命令 `ruleo`（原来定的是 `repo`，为什么改见 [修订](#revision-ruleo)），作为 devDependency 装进项目，版本跟着共享包一起锁住
- 一律用 `pnpm ruleo <命令>` 调用：`node_modules/.bin` 不在 PATH 里，直接敲 `ruleo` 找不到。skill 和 `AGENTS.md` 里的写法也照这个
- `create-ruleo` 仍然是单独的命令：它在项目还不存在时用 `pnpm create` 临时运行一次，而 `ruleo` 的命令要和项目里装的共享包版本一致，两者的安装方式不同（2026-12-18 推翻：create 并进了 ruleo，`create-ruleo` 只做转发，见 [修订](#revision-create)）

### 什么功能收进 CLI

一个功能满足下面至少一条才收进来：

1. **带着 agent 不知道的项目知识**：规则为什么这样定、报错了怎么改、哪些文件是生成的
2. **多步流程，agent 容易漏一步或做错**：发版必须用 `pnpm publish`、模板升级要按顺序改多个文件
3. **结果确定、能对照检查**：有明确的通过 / 失败和结构化输出，agent 可以「跑 → 改 → 再跑」

不收的：

- 只是给已有命令换个名字的（`dev`、`build`）：包一层什么也没多给，还多一份要维护的说明
- 关掉检查的开关：嫌规则严就用共享包的 `rules` 选项调（与 [创建项目](./create) 的「质量工具不给开关」一致）
- 需要人拍板的操作（`risky-paths` 的 `approve`）：必须留在 agent 调用不到的地方

### 第一版的命令

| 命令             | 做什么                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `check`          | 跑完 verify 的各项，`--changed` 只查这次改动影响到的包，结果统一成一种格式                                                                  |
| `explain <规则>` | 一条 lint / 依赖检查规则的原因、改法、正反例。数据已经有了（规则目录、中文说明、`fixtures/examples`、depcruise 的 `comment`），只差一个入口 |
| `info`           | 项目类型、用了哪些层、分层表、目录约定，agent 一次拿到项目结构                                                                              |
| `sync`           | 把各插件给 agent 的说明同步进 `AGENTS.md` 里有标记的区域，并把 skill 放进 `.claude/skills/`                                                 |
| `turbo-discover` | 从 `@ruleo/turbo-discover` 迁进来，成为内置插件，原包删除                                                                                   |

之后按需要再加：`doctor`（环境和生成文件是否过期）、`add <层>`（给已有项目补模板的一层）、`gen api`（OpenAPI 生成 DTO 和 MSW handlers）、`upgrade`（已生成的项目跟上新约定）、`release`（发版流程，本仓库和工具库、组件库模板用）。

### 输出约定：agent 优先

这些由 CLI 内核统一实现，插件拿不到、也改不了（见下文「内核和插件的边界」）：

- **默认不交互**：没有 TTY 时不提问，缺参数直接报错
- **每个命令都有 `--json`**；退出码区分三种情况：`0` 通过、`1` 发现问题、`2` 命令本身出错
- **报错第一行是一句完整的修改方法**，与 `ConventionsError`、`CreateError`、lefthook `fail_text` 的约定一致
- **只给建议，不直接改文件**（`generate` 只新建文件，例外见 [修订](#revision-generate)；`completion` 改家目录里的启动文件，见 [修订](#revision-completion)）：能确定的改法用 `--patch` 输出成 git diff，由人或 agent `git apply`（做法见 [CLI 与 skill](./cli-skills#提议-建议和改法用-git-diff-格式输出)）
- **快**：agent 每改一次就可能跑一次，`check --changed` 应当在几秒内返回

### 插件机制

**注册**：在项目根目录的 `ruleo.config.ts` 里显式列出，插件可以是项目里写的 `.ts`，也可以来自 npm 包。不按包名或目录自动发现。

```ts
// ruleo.config.ts
import { defineConfig } from '@ruleo/cli'
import { teamChecks } from '@team/repo-plugin'

import { deploy } from './scripts/repo/deploy.ts'

export default defineConfig({
  plugins: [teamChecks(), deploy()],
})
```

**插件能做两件事**：

| 能做的               | 例子                            | 规则                                                                                                       |
| -------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 新增命令             | `deploy:preview`                | 和内置命令或其他插件的命令重名时报错                                                                       |
| 往内置命令里加子命令 | 给 `check` 加 `check i18n-keys` | `check` 的每项检查是一条子命令（`check lint`、`check depcheck` …），插件可以往里加新的，和已有的重名时报错 |

（原来的说法是「单项」，全名写 `check.lint`，为什么改见 [修订](#revision-multiple)。）

```ts
// scripts/repo/deploy/index.ts
import { definePlugin, defineArguments } from '@ruleo/cli'

export const previewArguments = defineArguments({
  options: { env: { type: 'string', required: true, description: '目标环境' } },
})

export const deploy = definePlugin({
  name: 'deploy',
  apiVersion: 1,
  commands: {
    'deploy:preview': {
      description: '把当前分支部署到预览环境',
      args: previewArguments,
      // 只声明，用到时才加载；run 只返回数据，由内核输出成文字或 JSON
      run: () => import('./preview.ts'),
    },
  },
  // 往 check 里加子命令：pnpm ruleo check i18n-keys
  subcommands: {
    check: {
      'i18n-keys': { description: '多语言文案的键是否齐全', run: () => import('./i18n-keys.ts') },
    },
  },
})
```

具体的写法（参数怎么声明、`run` 模块怎么拿到类型、上下文里有什么）见 [实施方案的「插件 API」](/cli/plugin-api)。

**外部插件不能改动内置插件的行为**：

- 不能替换、删除或关闭内置命令和它的子命令，也拿不到内置检查的结果去改：只接收新增的子命令，各条的结果由内核汇总
- 插件之间同样不能互相改写，任何重名都报错，不按加载顺序决定谁生效
- 内置功能需要调整时，由内置插件自己提供选项，写在 `ruleo.config.ts` 里。选项只能在内置插件允许的范围内调，不提供关闭（同共享包的 `rules` 选项）；`check` 调用的工具查什么，仍然由工具自己的配置（`eslint.config.ts` 等）决定
- `check` 的输出和 `--json` 标出每条子命令来自哪个插件
- `ruleo.config.*` 加进 lefthook 的 `risky-paths`：它决定项目跑哪些团队的检查，agent 删掉一个插件就少了一批检查，要停下来请人 `approve`

**内核和插件的边界**：

| 内核（插件改不了）                                                        | 插件（内置的和外部的一样）               |
| ------------------------------------------------------------------------- | ---------------------------------------- |
| 读 `ruleo.config.ts`、加载插件、检查插件 API 版本                         | 每个命令、每项检查                       |
| 解析参数、生成 `--help`                                                   | 给 `info` / `sync` / `doctor` 提供的内容 |
| 输出：文字 / `--json`、退出码、报错格式、每一项来自哪个插件               |                                          |
| 共用的服务：列出 workspace 包（识别项目、算改动范围等做到对应命令时再加） |                                          |

输出约定放在内核，是为了让任何插件都没法破坏给 agent 的那套约定；共用的服务放在内核，经插件的上下文参数提供，是为了让插件之间不互相 import（`check` 要用项目类型时找内核，不找 `info` 插件）。

**内置功能也是插件**：放在 `@ruleo/cli` 包里的 `src/plugins/<名字>/`，用和外部插件完全相同的方式注册，内置插件之间也不互相改写。内置插件**只能引用插件 API 的公开入口**，由本包的依赖检查守着；否则内置插件能做到的事外部插件做不到，起不到验证机制的作用。

**CLI 不依赖它调用的工具**：`check` 调用项目里的 `lint`、`depcheck` 等脚本和工具，只负责汇总和整理格式，不把 ESLint、dependency-cruiser 放进自己的 `dependencies`（会和项目里的版本重复甚至不一致）。`explain` 的规则数据由 `@ruleo/eslint-config`、`@ruleo/depcruise-config` 导出，项目装了才能查。

**插件入口只放声明**：插件模块在每次调用 CLI 时都会被加载，哪怕这次跑的命令用不到它。所以入口只写名字、参数、描述，重的依赖一律在 `run` 里动态 import。一个插件在顶层引入 `typescript`，每次启动就多约 100 ms（见下文「启动开销」）。`doctor` 记录每个插件的加载耗时，超过阈值时报出是哪个插件。

**版本**：插件 API 是公开 API，按 semver 管理。插件把 `@ruleo/cli` 写成 peer 依赖并声明适用的 API 版本，CLI 加载时不兼容就报错，第一行写明插件要升到哪个版本。1.0 之前插件 API 标为实验性的。

### 暂不做 TUI

不用 OpenTUI 之类的库做全屏界面。以后真有人要长时间盯着看的场景（如 `check --watch` 的任务面板），做成单独的子命令和包，界面只读 `--json` 的输出，不自己实现逻辑。

## 原因

**为什么是一个 CLI 加 skill，而不是 MCP server**：命令的用法以 `--help` 为准，skill 只写什么时候用（见 [CLI 与 skill](./cli-skills)）；占的上下文比 MCP 的工具定义少，而且人和 agent 用的是同一套命令。

**为什么装进项目而不是全局安装**：`check`、`explain` 的结果取决于项目里装的共享包版本，全局装的新版 CLI 检查老项目会对不上。

**为什么插件要在配置文件里显式列出**：类型检查和 Knip 能看到插件被用到；每个命令从哪来一目了然；装了某个包不会悄悄多出命令或检查项。按包名自动发现（老版本 ESLint、Babel 的做法）做不到这些；按目录发现只适合项目里写的插件，团队没法发成 npm 包。

**为什么外部插件不能改动内置插件**：讨论时考虑过允许改写（显式声明 `override`、输出里标出来源），最后没有采用：

- 改写等于有了关掉检查的口子：换成一个什么都不查的实现，`check` 就总是通过。这和「质量工具不给开关」冲突，加再多限制也只是让口子难用一点
- 内置功能的行为只由 CLI 的版本决定，排查问题时不用先问「这个项目装了哪些插件」；agent 读到的 `explain`、skill 说明也一定和实际行为一致
- 真正要调整的地方，内置插件的选项和工具自己的配置已经能覆盖；内置插件确实不够用时，应该改 CLI 本身，而不是在项目里绕开

**为什么还要把内置命令拆成有名字的子命令**：插件往 `check` 里加检查、输出里标出每一项的来源、`--json` 逐项给出结果，都需要每一项有自己的名字。

**为什么内置功能也用插件实现**：一是设计统一，内置命令和团队的命令是同一种东西，读一个就会写另一个；二是插件 API 由我们自己先用，API 设计得不好会最先暴露；三是扩展需要的「每项检查有名字」本来就要有，不用插件实现时，内置和外部会变成两套代码路径。考虑过「内置命令直接写，只开放几个扩展点」：前期更快，但上面第三点会让两套路径越走越远。

**和同类工具的对照**：

| 工具                            | 插件怎么注册                                             | 内置功能是不是插件                                          | 能不能改动内置命令                                    |
| ------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------- |
| Yarn Berry                      | `.yarnrc.yml` 的 `plugins` 写路径                        | 是：`install`、`add` 在打包进 CLI 的 `plugin-essentials` 里 | 插件拿到和官方命令一样的 API                          |
| oclif（Heroku、Salesforce CLI） | CLI 的 `package.json` 的 `oclif.plugins`，用户还能自己装 | 是：连 `help` 都是 `@oclif/plugin-help`                     | 按「用户装的 → devPlugins → 核心插件」的顺序解析      |
| Vue CLI（`vue-cli-service`）    | 按包名 `vue-cli-plugin-*` 从依赖里自动发现               | 大部分功能是                                                | 插件用 `api.registerCommand` 注册命令                 |
| Nx                              | `nx.json` 的 `plugins` 显式列出                          | 不是，顶层命令固定                                          | 插件扩展任务推断、生成器、执行器，不加顶层命令        |
| Rush                            | `command-line.json` 里声明命令，不写插件代码             | 不是                                                        | —                                                     |
| gh                              | 名字以 `gh-` 开头、带同名可执行文件的仓库                | 不是                                                        | 不能：和核心命令重名时只能用 `gh extension exec` 调用 |

我们的做法：注册方式和内置功能用插件实现学 Yarn Berry、oclif；不能改动内置命令学 gh。Yarn 的插件文档写明 hooks 以后可能增减或修改，插件 API 公开后很难保持稳定，所以 1.0 前标为实验性的。按包名自动发现的 Vue CLI 已进入维护模式。

**为什么内置功能放在 CLI 包里，而不是由各共享包各自提供插件**：只有一个版本号，发版和排查都简单。各共享包提供插件的好处（CLI 不依赖所有包）用「工具从项目里调用、数据从共享包导出」也能得到。

**为什么暂不做 TUI**：主要用户是 agent，它用不了要靠键盘操作的全屏界面，最后还要另做一套 `--json`，等于两套界面；第一版的命令都是几秒就结束、输出一份报告，文字报告就够。另外 OpenTUI 的核心是 Zig 写的原生库，需要 Bun 1.3.14+，或 Node.js 26.4+ 加 `--experimental-ffi`，和项目的 `engines.node`（`.nvmrc` 是 24）不兼容。

## 代价与约束

内置功能用插件实现的代价，以及怎么控制：

| 代价                                                                                                    | 怎么控制                                                                                             |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **公开 API 会被内置功能撑大**：内置插件只能用公开入口，它需要的每个能力都成了公开 API，要按 semver 维护 | 1.0 前标为实验性的；内置插件想要一个外部插件不该有的能力时，先怀疑是设计问题，而不是给它开后门       |
| **前期更慢**：写第一个命令之前要先有注册机制                                                            | 不先设计完整的 API。先用最小的 API 写 `turbo-discover` 和 `check` 两个内置插件，再从里面抽出公开 API |
| **多一层间接**：找 `check` 的实现要经过注册表，报错栈也多一层                                           | 一个插件一个目录，目录名就是命令名；`pnpm ruleo --help --json` 列出每个命令来自哪个插件              |
| **插件之间容易互相依赖**：`sync` 要收集所有插件的说明，`check` 要用项目类型                             | 共用的能力做成内核服务，经上下文提供；插件之间不互相 import，由依赖检查守着                          |
| **启动变慢**：每次调用都要加载所有插件                                                                  | 插件机制本身每个插件约 0.2 ms，可以忽略；要防的是插件在顶层引入重依赖，见下文「启动开销」            |

其他约束：

- 插件 API 的类型和公开入口由测试守着：照 `vite-config` 的 `package.test.ts`，打包后在临时项目里装一个外部插件真实运行
- skill 里提到的每个命令和参数在 CLI 里必须存在，加测试检查（见 [CLI 与 skill](./cli-skills#代价与约束)）
- 插件来自 npm 包时，每次调用 CLI 都会运行它的代码；它和其他依赖一样受 [供应链防护](./supply-chain) 约束，只能由 `ruleo.config.ts` 显式引入

### 启动开销

2026-12-12 在本机实测（Node 24.22、M3 Pro，文件缓存已热，每种情况跑 30 次取中位数）。模拟的是 `ruleo --help`：加载 `ruleo.config.ts` → 注册每个插件的一条命令和一个检查单项 → 输出命令列表，`run` 都是动态 import，没有执行。

| 情况                                            | 耗时   |
| ----------------------------------------------- | ------ |
| 空的 Node 进程（`node -e ''`）                  | 21 ms  |
| 纯 JS 配置，0 个插件                            | 22 ms  |
| TS 配置，0 个插件（原生类型擦除）               | 40 ms  |
| TS 配置，10 个插件                              | 42 ms  |
| TS 配置，50 个插件                              | 51 ms  |
| TS 配置，10 个插件，用 jiti 加载                | 35 ms  |
| TS 配置，50 个插件，用 jiti 加载                | 42 ms  |
| 10 个插件，其中 1 个在顶层 `import typescript`  | 142 ms |
| 开启编译缓存（`NODE_COMPILE_CACHE`），50 个插件 | 31 ms  |
| 经 `pnpm exec` 调用（10 个插件）                | 172 ms |

结论：

- **插件机制本身可以忽略**：每多一个插件约 0.2 ms，50 个插件只多 11 ms
- **TS 配置有约 18 ms 的固定开销**，是第一次类型擦除的成本，和插件数量无关；jiti 有磁盘缓存，结果差不多，所以选哪种方式加载配置不看性能。开启编译缓存后 50 个插件降到 31 ms，落地时评估 CLI 自己开启它
- **要防的是插件在顶层引入重依赖**：一个 `typescript` 就多 100 ms，而且每次调用都要付。所以有「插件入口只放声明」这条约束
- **最大的固定开销是 `pnpm exec`**，约 130 ms，比 50 个插件加起来还多。`check` 本身要跑 ESLint、tsc，几秒起步，这些都感觉不到；`info`、`explain`、`--help` 这类快命令算上 pnpm 约 200 ms，相对 agent 每一步思考的几秒也不影响节奏，所以仍然统一用 `pnpm ruleo` 调用

Windows、CI 和冷启动会更慢。实现后给内置插件加一个测试：加载插件入口后，检查实际加载了哪些模块，不能出现只有 `run` 才用得到的依赖。比较模块列表比计时稳定，不会因为机器快慢而时过时不过。

### 落地前要定的

分阶段的实施步骤和每一步的完成标准见 [ruleo CLI 实施方案](/cli/roadmap)。

- 参数解析用哪个库、配置文件用 Node 原生类型擦除还是 jiti 加载（两者耗时差不多，按兼容性和报错信息选）
- `check` 的单项怎么划分、`--changed` 怎么算影响到的包（可以复用 lefthook typecheck 的做法）
- `explain` 需要共享包导出的数据格式
- `risky-paths` 加上 `ruleo.config.*`
- 实现以后这篇改为「试验中」，补上具体文件；`turbo-discover` 迁入后更新 [turbo 配置](./turbo-discover) 里的包名

## 修订：重写内核骨架（2026-12-12） {#revision-kernel}

第一版骨架写出来后，按「结构清晰、启动快、类型安全、懒加载、命令行健壮、好调试好测试」重新过了一遍，在临时项目里实测出一批问题（插件里没接住的异常让进程以 `1` 退出、`check` 里一项抛错其他结果全丢、大输出接管道被截断、参数声明推不出类型、只能起进程测），据此改了下面几处。上文的决策没有变的不重复。

（组命令后来并进了子命令：下面的 `group: true`、`items` 现在是 `multiple: true`、`subcommands`，见 [修订](#revision-multiple)。）

**`check` 不再是内核里的特例，而是组命令**。原来内核里写死了扩展点 `check`，它的知识散在保留名字、类型、注册表、解析、执行、帮助六处，`info`、`sync` 还要各来一遍。现在命令的声明可以写 `group: true`：它自己没有 `run`，执行的是各插件用 `items` 加进来的单项。`check` 由内置插件 `check` 声明，内核只认「组命令」这一种东西。

- 外部插件也能声明自己的组命令：只是多写一个 `group: true`，不开放的话内置插件就有了外部插件没有的能力
- `pnpm ruleo check` 跑全部单项，`pnpm ruleo check lint typecheck` 只跑写了名字的；单项并发执行、互不影响，一项出错只记在它自己头上，退出码是 `2`（内核并发启动各个单项，但 `check` 内置的几项在插件里排队，一个跑完再跑下一个，原因见 [路线图](/cli/roadmap#phase-2)）
- 「不能替换、任何重名都报错」不变

**参数自己校验，`parseArgs` 只用来分词**。原来用 strict 模式，再按 `code` 把英文报错换成写了改法的中文，出错的参数要从 message 的引号里取，升级 Node 可能就对不上。现在语法固定为 `repo [全局参数] <命令> [参数]`，命令名是全局参数之后的第一个词；`parseArgs` 只负责认出哪个词是参数、带不带值，校验逐个词自己做。

- 位置参数、数字、可选值、必填、可以写多次都要自己查，合成一遍后每种错都有稳定的 `code` 和写明改法的报错
- 名字写错时给出相近的（命令、参数、单项、可选值）
- 插件的声明在注册时检查，写错的算到插件头上；原来 `type: 'number'` 会被报成使用者「参数写错了」
- 代价：约 200 行校验代码要自己维护，`test/command-line.test.ts` 逐种写法守着

**参数的类型从声明推到 `run`**。参数用 `defineArguments` 单独声明成常量，`run` 模块写 `defineRun<typeof 这个常量, 选项>`；`definePlugin` 检查每条命令的 `run` 是不是按它的 `args` 写的，并把各个 `run` 要求的选项合成工厂的参数类型。

- 参数不能和命令写在同一个常量里：`run` 模块要反过来引用声明的类型，写在一起是循环引用（TS7022，实测）
- 仓库的 lint 不允许 `args` 这样的缩写出现在标识符里，所以函数叫 `defineArguments`；声明和上下文里的属性名仍是 `args`
- 选项经 `context.options` 交给 `run`。原来选项只在 `definePlugin` 的闭包里，懒加载的 `run` 模块拿不到，所以去掉了 `definePlugin((options) => …)` 的写法

**`run` 可以返回 `text`，可以抛 `UsageError`**。原来文字模式把 `data` 打成 JSON，`turbo-discover` 那样的报告没地方放；现在 `text` 是文字模式下的正文，`data` 只给 `--json`。原来插件抛的异常一律报成「插件出错了，修复插件或去掉它」，插件没法告诉使用者「先运行 pnpm build」；现在抛 `UsageError` 时原样输出。

**上下文只放内核本来就知道、或多个单项要共用一份的东西**：`args`、`options`、`cwd`、`root`、`mode`、`log`、`signal`、`workspace`。

- 运行工具和 git 不放进上下文（讨论后定的）：插件自己用 `node:child_process` 调用，把 `signal` 传进去。上文「内核和插件的边界」里的「调用项目里的工具」因此不再是内核服务
- `workspace` 自己读 `pnpm-workspace.yaml` 再按 glob 找目录。本仓库 15 个包实测：自己读 0.4 ms，`turbo query` 44 ms，`pnpm ls` 144 ms；也不要求项目装了 turbo（模板生成的项目没有）。只认 `packages` 最常见的两种写法，认不出时改用 `pnpm ls`，结果仍然是对的
- 识别项目类型、算改动范围、写文件（`--patch` 时改成出 diff）等做到 `info`、`check --changed`、`sync` 时再加：现在加了没有使用者来检验接口

**进程外壳和内核分开**。只有 `src/bin.ts` 碰 process，内核是 `run(argv, io)`，返回退出码。原来入口一 import 就执行、输出模块直接写 `process.stdout`，只能起进程测，也没法打断点。下面是在原来的骨架上实测到的行为和现在的对照：

| 情况                                   | 原来                                  | 现在                                              |
| -------------------------------------- | ------------------------------------- | ------------------------------------------------- |
| 插件里没接住的 rejection、定时器里抛错 | 退出码 `1`，`--json` 时 stdout 是空的 | 和其他报错一个格式，退出码 `2`                    |
| `ruleo check \| head -1`               | 打印 EPIPE 的堆栈                     | 安静退出                                          |
| 插件留下定时器                         | 进程不退出                            | 结果输出完就退出                                  |
| 插件 `console.log`                     | `--json` 的 stdout 不再是合法的 JSON  | 运行期间改写到 stderr                             |
| Ctrl+C                                 | 直接结束                              | 触发 `context.signal`，最多等 1 秒，以 `130` 退出 |

「结果输出完就退出」带来两件要处理的事：

- 要等 stdout 写完再退出。管道是异步写的，写完马上 `process.exit` 时 1 MB 的输出实测只剩 64 KB；现在在写完的回调里退出，`test/process.test.ts` 用 2 MB 的输出守着
- `run` 返回的 Promise 一直不结束、进程又没有别的事可做时，不能当成成功：报 `PLUGIN_UNFINISHED`，退出码 `2`

**调试**：`--debug`（或 `RULEO_DEBUG=1`）在 stderr 打印每一步做了什么、花了多久，报错带一路的原因和堆栈；发布的产物带 source map，堆栈指回源码。仓库里 `node --inspect-brk packages/cli/src/bin.ts <命令>` 可以直接断点。

**开启编译缓存**（上文「落地前要定的」里留的一项）：`bin.ts` 在加载内核之前调用 `enableCompileCache()`。2026-12-12 在同一台机器上重新量的 `--help`（35 次取中位数）：

| 情况                                           | 耗时  |
| ---------------------------------------------- | ----- |
| 空的 Node 进程                                 | 20 ms |
| 发布的产物，没有配置文件                       | 25 ms |
| 发布的产物，TS 配置加 10 条命令，关掉缓存      | 40 ms |
| 发布的产物，TS 配置加 10 条命令                | 26 ms |
| 仓库里直接跑 `src/bin.ts`，TS 配置加 10 条命令 | 47 ms |

仓库里直接跑源码多出来的时间省不掉：入口本身是 TS，加载类型擦除器的十几毫秒发生在打开缓存之前。使用方装的是产物，不受影响。内核自己只占 3～5 ms，没有再拆成懒加载。

懒加载的守护也改了做法：`test/process.test.ts` 用 Node 的加载钩子记下一次运行实际加载了哪些文件，逐条命令对照（`--help` 一个 `run` 模块都不加载，`check lint` 只加载 `lint` 的）。

具体文件和测试的分层见 [实施方案](/cli/development#structure)。只在 Node 24.22 上跑过，Node 22 还没有验证。

## 修订：命令改名为 ruleo，check 和 turbo-discover 落地（2026-12-13） {#revision-ruleo}

实施方案的阶段 0～2 做完了（具体文件见 [实施方案](/cli/development#structure)）：`turbo-discover` 迁成内置插件、原来的包删除，`check` 有了六个单项和 `--changed`。过程中定下和改掉的几处（这里的「单项」现在是 `check` 的子命令，见 [修订](#revision-multiple)）：

**命令名从 `repo` 改成 `ruleo`**。原来的决策写「一律用 `pnpm repo <命令>` 调用」，落地时实测跑不到我们的 CLI：

| 写法                                                 | 实际运行的                                                       |
| ---------------------------------------------------- | ---------------------------------------------------------------- |
| `pnpm repo --help`                                   | `npm repo` 的帮助（Open package repository page in the browser） |
| `pnpm repo turbo-discover`                           | `npm repo turbo-discover`：去 npm 查名为 turbo-discover 的包     |
| `package.json` 里加 `"repo": "…"` 脚本再 `pnpm repo` | 还是 `npm repo`，脚本盖不掉它                                    |
| `pnpm exec repo --help`、脚本里写 `repo …`           | 我们的 CLI                                                       |

pnpm（10.18）把一批命令原样转给 npm，`repo` 在里面。`pnpm exec repo` 能用，但留着这个名字，谁照习惯敲了 `pnpm repo check`，npm 就会去查名为 check 的包，所以换名字。

- 只换了 bin：包名 `@ruleo/cli`、配置文件 `ruleo.config.ts`、环境变量 `RULEO_DEBUG` 没有跟着改，这几个不经过 pnpm 的命令解析
- 以后正式定名时，名字不能和 pnpm 自己的命令、它转给 npm 的命令重名；定之前用 `pnpm <名字> --help` 试一次

**`check.turbo` 由 turbo-discover 插件提供**，不写在内置插件 `check` 里。内置插件之间不互相引用，`check` 调不到发现程序；turbo-discover 插件用 `items` 往 `check` 里加一个单项，和外部插件加单项走的是同一条路。这条约束现在有 lint 规则守着（按 `src/plugins/` 下的目录生成）。

**`check` 的单项调用各包的同名脚本**，不直接调工具：有 turbo.json 时经 turbo（没变的包命中缓存），没有时逐包 `pnpm run`。这样「`check` 的结果和 `pnpm verify` 一致」是自然成立的，代价是拿不到工具的结构化输出：现在每个单项给出通过 / 失败、出错的包和工具的原始输出，解析成逐条 Issue 留到以后。

**`--changed` 的范围**（上文「落地前要定的」里留的一项），由内核服务 `workspace.affected()` 算一次、各单项共用：

- 改动 = 当前分支从主分支分叉之后的全部改动：分支上的提交、未提交的改动、未跟踪的文件。提交之后再跑不会变成什么都不查；在主分支上就只剩未提交的
- 影响到的包 = 改动所在的包，加上依赖它们的包
- 不属于任何子包的文件（lockfile、turbo.json、根目录的工具配置）改了，所有包都算受影响，只有 `*.md` 例外

第三条比 turbo 宽。2026-12-13 实测 `turbo run --affected`（2.11）：改动的范围和上面第一条相同，但根目录的文件里只有 `turbo.json` 算影响全部，改 `.oxlintrc.json`、`pnpm-lock.yaml`、`package.json` 都只算根目录自己，而 lint 任务的输入里明明有 `.oxlintrc.json`。`--changed` 说通过、完整检查却失败，比多查几个包更糟；有 turbo 的仓库里没变的包直接命中缓存，多查的成本很低。也因为这个差别，范围自己算，不交给 turbo；没有 turbo 的项目（模板生成的）本来也要能算。

**内核服务报的错原样往外传**。`workspace.affected()` 在不是 git 仓库的地方报 `AFFECTED_NOT_GIT`，这个错是从插件的 `run` 里抛出来的；原来所有从 `run` 里出来的非 `UsageError` 都算「插件出错了，修复插件或去掉它」，现在内核自己的报错保留原来的 `code` 和改法。

**`turbo-discover --patch`** 按 [CLI 与 skill](./cli-skills#提议-建议和改法用-git-diff-格式输出) 的提议实现了，有一处不同：没有用 jsonc-parser 的 `modify` 改文件。它自带的格式化会把改动处前后的行一起重排（`"dependsOn": ["^build"]` 被展开成三行），diff 里多出无关的改动；现在只用它的解析结果找位置，要加的文字自己拼。jsonc-parser 是 `@ruleo/cli` 的第一个运行时依赖，只在 `--patch` 时加载。

还没做的：`explain`、`info`、`sync`、skill、插件 API 对外（阶段 3～5），以及 `check` 的逐条 Issue。只在 Node 24.22 上跑过，Node 22 还没有验证。

## 修订：info 落地（2026-12-14） {#revision-info}

阶段 3 里的 `info` 做完了（`explain` 还没有），具体文件见 [实施方案](/cli/development#structure)。定下来的几处：

（下面的 `info.project`、`info.layers` 现在写成 `info project`、`info layers`，组命令并进了子命令，见 [修订](#revision-multiple)。）

**`info` 是组命令，内核没有改**。和 `check` 一样由内置插件声明 `group: true`，内置 `info.project`、`info.layers` 两个单项，外部插件用 `items` 往里加。上文「`info`、`sync` 照这个写，不要在内核里加分支」第一次被验证：组命令这一种东西够用。

**分层表由 `@ruleo/depcruise-config` 导出，CLI 读项目自己的配置**。上文定了「CLI 不依赖它调用的工具，数据由共享包导出」，`info.layers` 是第一个这样做的：

```mermaid
flowchart LR
  i["info.layers"] -->|"1. 加载"| c["包的 .dependency-cruiser.ts"]
  i -->|"2. 从配置的位置解析"| p["项目装的<br/>@ruleo/depcruise-config"]
  p -->|"describeConfig(配置)"| d["预设、源码目录<br/>分层表、目录约定"]
  class d ghHit
```

- `defineConfig` 的返回值里看不出用的是哪个预设，所以它把用到的选项记下来，新导出的 `describeConfig` 按**生效的**配置讲出分层表：改了 `sourceDirectory`、在 `rules` 里关掉的分层规则都反映出来，和 `pnpm depcheck` 实际拦的一致
- 考虑过两种更省事的做法，没有采用：只用已有的 `FRAMEWORKS` 导出再按依赖猜框架（项目改过配置时给出的表是错的）；在 CLI 里写一份分层表（会和实际规则脱节）
- 代价：`@ruleo/depcruise-config` 的公开入口多了 `describeConfig`，预设里每一层多了 `description`、多了 `conventions`，它们和文档站预设页的分层表是两份手写的内容
- 配置加载失败、装的共享包太旧或装坏了时这一项报错，第一行是改法；没配依赖检查时写「跳过」，不算错。配置不是 `defineConfig` 生成的（手写的、JSON）也不算错：一开始是报错，但手写配置是合法的用法，monorepo 里有一个这样的包就会让整项每次都失败，所以改成把这个包单独列出来、其他包照常给
- 读不出含义的改动不猜：整条替换的规则、`exclude` 加的例外、`forbidden` 里另加的规则都只标出名字，让读的人去看配置

**「用了哪些层」指架构分层**，不是 create 模板的层。`create-ruleo` 生成项目时不记录模板名和层，层名只存在于模板仓库里，生成后的项目查不到；而 agent 放代码时要知道的是「这一层的目录建了没有」。所以 `info.layers` 给每一层标出目录在不在。模板的层等做 `add <层>` 时再定要不要记。

**「识别项目类型」没有做成内核服务**。上文写「识别项目类型……做到 `info` 时再加」，做的时候按上下文的标准（「内核本来就知道」或「多个单项要共用一份」）重新看了一遍：

- 现在只有 `info.project` 一个使用者。`info.layers` 的框架来自依赖检查的配置，不靠它
- 它只是 `manifest` 的纯函数（`dependencies` / `peerDependencies` 里有没有 `vue`、`react`），以后搬进内核不费事
- 加进内核就成了公开 API，内核也开始认识具体的框架名

所以先放在 `src/plugins/info/` 里（做 `generate` 时有了第二个使用者，已经提成 `WorkspacePackage.framework`，见 [修订](#revision-generate)）。`check` 或外部插件要用时，再提成 `WorkspacePackage.framework`：届时有两个使用者，接口才有东西检验。这和上文「现在加了没有使用者来检验接口」是同一个理由。

**项目类型只给能确定的**：单包还是 monorepo、有没有 turbo、包管理器、Node 版本要求、每个包的框架和脚本名。不判断应用还是库（没有可靠的依据）；框架只在 `devDependencies` 里出现的不算（测试样例、文档站），两个都有时不猜。

还没做的：`explain`、`sync`、skill、插件 API 对外，以及 `check` 的逐条 Issue。

## 修订：文字输出加颜色（2026-12-14） {#revision-color}

`info` 的第一版文字输出是一张四列的宽表，一半的行超过 100 列，终端里折行后看不出结构。改版时定了两件和内核有关的事：

**颜色由内核决定开不开，插件只读 `mode.color`**。上色的条件是「人对着终端看」：stdout 接着终端，不是 agent，没有被 `NO_COLOR` 关掉；`FORCE_COLOR` 可以强制。`--json`、`--patch`、管道和 agent 拿到的始终是纯文本，规则见 [命令参考](/cli/reference#color)。

- 放在内核是因为它符合上下文的标准：接没接着终端、是不是 agent，内核本来就知道；状态行（`✓` `✗`）和各单项的正文也要用同一个开关，不然同一次输出里有的带颜色、有的不带
- 插件 API 只多了 `mode.color` 一个布尔值，没有提供上色的函数：Node 自带的 `styleText` 够用，内核不必再包一层。代价是插件要记得传 `validateStream: false`（不传的话 Node 会去看 `process.stdout`，和内核的判断可能不一致），写法在 [实施方案](/cli/plugin-api) 里
- agent 运行时不上色，即使它给了一个终端：颜色码对模型是干扰，而 `info` 的主要读者之一就是 agent

**正文分了段的单项，和下一项之间空一行**。规则由内核按正文里有没有空行判断，不是给 `info` 开的特例：`check` 里工具的原始输出分了段时也适用，只有一两行的正文（「跳过：……」）照旧紧挨着。

排版本身（拆成几张窄表、每行不超过 100 列、中文按词折行）留在 `info` 插件里，没有做成内核服务，理由和「识别项目类型」一样：现在只有一个使用者。

## 修订：新增 run，内核能把终端交给子进程（2026-12-14） {#revision-run}

新增内置命令 `pnpm ruleo run`：列出根目录和各包的脚本，搜索、选一个运行，从仓库里哪个目录运行效果都一样（用法见 [使用](/cli/usage#run)）。它是给人用的，不在第一版的命令表里。和上文两条约定的关系：

- **默认不交互**不变：只有接着终端、而且不是 CI 和 agent 时才打开列表；否则缺参数直接报错，`--json` 列出全部脚本
- **暂不做 TUI** 不变：列表只是一个问题、最多 12 行，选完就把终端交给脚本，不是常驻的全屏界面

**在包目录里起 `pnpm run`**，而不是 `pnpm --filter`。原型里实测（Node 24.22、pnpm 10.18），参照是 `cd 包目录 && pnpm run probe`，从根目录、子包、子包深处、另一个包四个目录起：

| 做法                                     | 和参照的差异                                                        |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `pnpm run`，cwd 设成包目录               | 四个目录都一致（cwd、`npm_*`、`INIT_CWD`、PATH、pre / post 钩子）   |
| `pnpm --filter 名字 run`，cwd 是起始目录 | `INIT_CWD` 随起始目录变，多出 `npm_config_recursive=true`           |
| `pnpm --dir 包目录 run`                  | `INIT_CWD` 随起始目录变，多出 `npm_config_dir`、`npm_config_prefix` |
| 自己 `sh -c` 跑命令                      | 没有 `npm_*`、`INIT_CWD`，pre / post 钩子不跑                       |

`test/run/process.test.ts` 按同样的四个目录对照，改成 `--filter` 时测试会失败。打印给人看的等价命令还是写 `pnpm --filter <名字> run <脚本>`，因为它在哪个目录都能照着敲。

**参数原样交给 pnpm，不再加 `--`**。pnpm 10 把脚本名后面的词全部原样交给脚本，`--` 也不例外：`pnpm run test -- --watch` 时脚本收到的是 `-- --watch`，tsc、knip 都会因此报错。原型的记录写的是 `--` 被去掉了，那是因为它用 `node -e` 打印参数，`--` 被 node 自己吃掉了；换成脚本文件实测，`--` 一直在。使用者在 `pnpm ruleo run 包 脚本 -- 参数` 里写的 `--` 只用来告诉 ruleo 后面的不是它的参数。

**子进程运行期间不处理 SIGINT**。终端里按 Ctrl+C，SIGINT 发给整个前台进程组，ruleo、pnpm 和脚本都会收到。原型里让脚本收到 SIGINT 后收尾 2.5 秒：

| ruleo 的做法                               | 结果                                                  |
| ------------------------------------------ | ----------------------------------------------------- |
| 照原来的 bin.ts：触发 `signal`，1 秒后退出 | 1 秒就回到 shell 提示符，脚本的收尾输出写在提示符后面 |
| 不理 SIGINT，等子进程退出                  | 脚本收尾完才回到提示符，退出码 130 原样传出           |

所以 bin.ts 在子进程运行期间不理 SIGINT，等子进程退出后按它的退出码退出（被信号结束时是 128 + 信号编号）；只发给 ruleo 的 SIGTERM（`kill <pid>`）转给子进程。脚本会收到两次 SIGINT（终端一次、pnpm 转发一次），直接跑 `pnpm run` 也是这样。

这件事插件自己做不到：信号由 bin.ts 处理，插件起的子进程继承了终端，按 Ctrl+C 时 ruleo 仍会 1 秒后退出。所以内核加了：

- `Io` 和上下文的 `terminal`（stdin 和 stdout 都是终端时才有，CI 和 agent 里上下文给 `undefined`）、`foreground(命令, 参数, { cwd })`：把终端交给子进程，返回它的退出码
- `Result.exitCode`：设了就按它退出，不输出状态行；组命令的单项不能设

**选择列表用 clack**。原型里用同样的场景（输入、回车后子进程读一行 stdin、按 Esc、按 Ctrl+C）试了四个库，和手写的对照：

| 方案             | Esc             | Ctrl+C                        | import 耗时 | 依赖    |
| ---------------- | --------------- | ----------------------------- | ----------- | ------- |
| 手写（readline） | 130，终端已还原 | 130，终端已还原               | 0.5 ms      | 0       |
| @clack/prompts   | 130，终端已还原 | 130，终端已还原               | 15.5 ms     | 6 个包  |
| @inquirer/search | 不响应，卡住    | 130                           | 18.4 ms     | 11 个包 |
| enquirer         | 130             | 崩溃（`ERR_USE_AFTER_CLOSE`） | 4.2 ms      | 4 个包  |
| prompts          | 不响应，卡住    | 130                           | 5.4 ms      | 3 个包  |

能用的库只有 clack。最初手写在 readline 上，按键、画 12 行、按显示宽度截断、还原 raw mode 约 300 行；它省下的只是 clack 多出的约 15 ms 加载，而 clack 只在 `ruleo run` 打开列表时动态加载（`--help`、`--json` 都不加载，pnpm 自己启动就要约 170 ms）。为这 15 ms 维护一套按键和画面，复杂度不值得，所以改用 clack。

后来要按包分组显示（包名只写在每组第一行、只有光标行显示命令），@clack/prompts 的 `autocomplete` 画面是固定的，于是换成它下面的 @clack/core：`AutocompletePrompt` 照样管按键、搜索框和还原终端，画面由 `render` 返回整帧字符串，自己画大约 100 行。依赖也少了一层（不再装 @clack/prompts）。接入时要注意三处：

- 它自带的过滤是子串匹配，不能排序：`options` 写成函数、返回下面打分排好的结果；`options` 是函数时不传 `filter`，core 就不再过滤
- 没有匹配时按回车，它给出 `undefined`：用 `validate` 报 `no matching script`，列表留着
- 换了搜索词，它把光标留在原来那一项上（还匹配的话），输入 `cli` 回车会选中刚打开时的第一项 `ruleo prepare`：每次换词都排出新对象，它找不到原来那项，光标就回到最匹配的一个

和手写的比，少了 `Ctrl+P` / `Ctrl+N` 移动；多了 readline 的编辑键（`←` `→`、`Ctrl+U` 等）。搜索时组的顺序按组里最匹配的一个，所以排在前面的组里可能夹着比后面的组更弱的匹配：这是分组的代价，换来的是一眼能看出脚本属于哪个包。

搜索也是手写的打分：原型里先写好 16 条期望，再试 fzf、uFuzzy、fuse.js 等匹配器，只有手写打分 16 条全对，事后补写的 10 条也全对。落地时补了一档「包名完全相同」：根目录的包叫 `ruleo`，它的 `build` 原来会和 `@ruleo/cli` 的 `build` 一起排第一。搜索不看命令的内容：看了以后每种匹配器的结果都变差（"lefthook" 先命中根目录的 `prepare`）。

**列表里不放包管理器自动执行的脚本**（2026-12-23 补充）。`prepare`、`prepack` 这类生命周期脚本和 `prebuild` 这类 pre / post 钩子不用手动选，几乎每个包都有一条，只会让列表变长。只从给人选的列表里去掉：`--json` 是给程序读的完整清单，写全包和脚本时也照常运行。`version`、`publish` 虽然也会被自动执行，但常有人当普通脚本用（如 `changeset version`），藏掉会找不到，所以留着。

还没验证的：Windows（信号和伪终端的行为不同）、Node 22。

## 修订：命令可以带子命令（2026-12-15） {#revision-subcommands}

内核原来只认「命令」和「组命令的单项」。新的内置命令 `ai`（把团队仓库里的 rules、skills、MCP 同步进各个 AI 工具）有 init、pull、status、uninstall 四个动作，最初用一个位置参数 `action` 凑出来：`pnpm ruleo --help` 里看不到这四个动作，每个动作能用哪些参数也只能在 `run` 里自己查。于是内核加上子命令：一条命令下面挂几条有名字的子命令，写成 `pnpm ruleo <命令> <子命令> [参数]`，每条子命令有自己的说明、参数声明和 `run`。写法见 [实施方案](/cli/plugin-api)。

考虑过的其他写法：

| 写法                                | 为什么没选                                                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 一个位置参数选动作（原来的做法）    | 帮助里看不到动作；参数是所有动作的并集，哪个动作能用哪个只能运行时查，类型也推不出来                                                                              |
| 拆成独立命令 `ai:init`、`ai:pull`…… | 内核不用改，但写法变成 `pnpm ruleo ai:pull`，和 `pnpm ruleo check lint` 的习惯不一致；「只写 `pnpm ruleo ai` 看状态」要再加一条命令；帮助里几条平铺，看不出是一组 |
| 借组命令：每个动作是一个单项        | 组命令的意思是「全部跑或选几项一起跑、并发、共用组命令的参数」：单项没有自己的参数、不能设 `exitCode`，`pnpm ruleo ai` 会把四个动作同时跑一遍                     |

所以子命令是和组命令并列的第三种命令。（第二天推翻了：组命令并进了子命令，下面标了「已改」的几条以 [后面的修订](#revision-multiple) 为准。）几处取舍：

- **默认的子命令写在命令上**（`default: 'status'`），不在子命令上标 `default: true`：只有一处，类型是子命令名的联合，写错在编译时报，也不会出现「标了两条」
- **命令本身不带 `run` 和 `args`**：只写命令名时执行什么由 `default` 决定，不再有第二个来源；命令级的共用参数会带出「写在子命令名前面还是后面」的问题，先不做，需要共用的参数在几条子命令里各声明一次。**已改**：一次可以执行几条的命令，参数写在命令上
- **子命令名紧跟在命令名后面**（中间只能有全局参数）：和命令名前面只认全局参数是同一个理由，`--x y` 里的 `y` 是不是值要等知道是哪条子命令才能判断，内核不猜。命令名后面第一个以 `-` 开头的词说明没写子命令，剩下的交给默认的那一条，所以 `pnpm ruleo ai --json`、`pnpm ruleo ai --verbose` 都能用；代价是默认子命令的位置参数要写出子命令名（`pnpm ruleo ai foo` 里的 `foo` 总是子命令名）
- **全名写成 `ai pull`**（中间一个空格），`--json` 的 `name`、状态行、`--debug` 和 `runCommand` 都用它：和命令行上的写法一样，照着就能敲。不用 `.`：那是单项的全名（`check.lint`），两种东西要分得开（**已改**：单项也写成 `check lint`）；不用 `:`：命令名已经用它分段（`deploy:preview`）
- **子命令只能由声明命令的插件写**：子命令是这条命令自己的接口，不像组命令那样汇总各插件的内容；插件之间要扩展，还是往组命令里加单项。**已改**：声明了 `multiple: true` 的命令，别的插件能往里加
- **不嵌套**：子命令下面不再有子命令，也不能是组命令。现在没有要用的地方

类型上的一处细节：在声明里禁止某个字段（带子命令的命令写了 `run`、普通命令写了 `default`）不能写成 `never`。`definePlugin` 拿声明和检查用的类型取交集，写了的值和 `never` 对不上时 TypeScript 把整条命令的类型化成 `never`，报错落到这条命令的每个字段上；换成一个以说明为键的对象类型，报错只落在写错的字段上，还带着说明。子命令的 `run` 在声明的形状里也是可选的、由检查用的类型要求：写成必填的话，漏写一个 `run` 会让整份声明推不出来，别处的错跟着报不出来。`test/types.test.ts` 守着这些。

## 修订：新增 ai，取代计划中的 sync（2026-12-15） {#revision-ai}

新增内置命令 `pnpm ruleo ai`：把一个团队仓库里的 rules、skills 和 MCP 按每个 AI 工具的格式写进它们读的位置（Claude Code、Cursor、GitHub Copilot、Codex、Antigravity），用法见 [使用](/cli/usage#ai)、[命令参考](/cli/reference#ai)。做法参考 [Tencent/teamai-cli](https://github.com/Tencent/teamai-cli)：它没有叫 `ai` 的命令，对应的是 `teamai init` / `pull` / `uninstall`。

**取代实施方案阶段 4 的 `sync`**。`sync` 原来要做的是「把给 agent 的说明写进 `AGENTS.md` 的区域、把 skill 放进 `.claude/skills/`」，`ai` 做的是同一件事，范围更大（五个工具、MCP），内容来自团队仓库而不是 CLI 自己。CLI 和插件附带的 skill 以后作为 `ai` 的另一个来源加进来，不再单独做 `sync`。

**照搬 teamai 的模型**（使用者选的，没有采用「源文件放在项目里、生成的文件提交」的做法）：

| 方面       | 做法                                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 源         | 独立的团队仓库，克隆到 `~/.ruleo/ai/`；项目里只有生成的文件                                                                                            |
| 范围       | `workspace` 写进项目，`user` 写进家目录                                                                                                                |
| 归属       | 账本记下 ruleo 写进去的每个文件和 MCP 条目的哈希：只改还是 ruleo 写的样子的；你改过的保留，不是 ruleo 写的跳过（内容恰好一样也不认领），`--force` 才动 |
| 不污染 git | workspace 下写进项目的文件列进 `.git/info/exclude` 里 ruleo 的一段，每个项目一段（几个 worktree 共用这个文件）                                         |
| 工具       | 所有按工具区分的事实（路径、格式）只写在 `src/plugins/ai/tools.ts` 的描述表里，照 teamai 的工具描述符；没装的工具不写、不建目录                        |
| 合并       | 有标记的区域只改区域内（标记坏了整个文件不动）；MCP 只改 ruleo 管的条目，JSONC 注释、TOML 的其他段保留                                                 |

**写成子命令**：`init`、`pull`、`status`（只写 `pnpm ruleo ai` 时执行它）、`uninstall` 四条子命令各有自己的参数，帮助里能看到，用错了由内核报错。最初是一个位置参数 `action`，为此内核加了子命令，见 [修订：命令可以带子命令](#revision-subcommands)。

**和上文约定不一样的地方**：

- **会写文件**。约定是「只给建议不直接改，能确定的改法用 `--patch`」。`ai pull` 的目的就是写进各工具的位置，而且写的是 ruleo 自己管的文件（git 也看不到），所以直接写；`status` 和 `--dry-run` 只看不改。`--patch` 不支持：大部分文件在项目之外（家目录、exclude 掉的文件），diff 没法 `git apply`
- **`status` 有差别时退出码 1**，和 `check` 一样表示「发现了问题」，agent 和脚本能据此决定要不要 `pull`；`pull` 里你改过的、不是 ruleo 写的只在 `issues` 里提示，退出码仍是 0（照 teamai）

**和 teamai 不一样的地方**：

- 不做 culture、agents 和命名空间。`push`、hooks、角色、自动同步当时也没做，第二天加上了，取舍见 [后面的修订](#revision-ai-team)
- MCP 的源是 `mcp/mcp.json` 而不是 YAML，免得多一个依赖；`${变量}` 不展开成明文（teamai 会），由工具自己取值，密钥不落到文件里。Codex 不展开 `${变量}`（[文档](https://developers.openai.com/codex/mcp)只有按变量名取值的字段，[源码](https://github.com/openai/codex/blob/f3fbc8be3a185f7264fe6c065c402125c8f0beed/codex-rs/rmcp-client/src/utils.rs)里 `env`、`http_headers` 的值原样使用），能对应上的换成 `env_vars`、`env_http_headers`、`bearer_token_env_var`，对应不上的原样写并警告；Antigravity 的文档没写，不猜，原样写
- Codex 在项目里没有规则目录，teamai 用 SessionStart hook 注入；这里写进项目 `AGENTS.md` 的区域（使用者选的）。`AGENTS.md` 通常是项目提交了的文件，这一段会出现在 `git diff` 里
- Claude Code 的项目级 skills 写 `.claude/skills/`、MCP 写 `.mcp.json`（teamai 标为未知，或写在 `~/.claude.json` 按项目的那一份里）；Cursor 的 skills，teamai 标的是「不知道读不读」，这里不写
- Antigravity 的 MCP 按[它的文档](https://antigravity.google/docs/mcp)写：项目级的写 `.agents/mcp_config.json`（teamai 标的是「不知道读不读」，最初没有写，2026-12-16 核对文档后补上）；超时换算成整数秒的 `timeoutSeconds`；文档写明不支持旧的 HTTP+SSE，`sse` 的服务不写给它并警告。Codex 也一样：[文档](https://developers.openai.com/codex/mcp)只列了 stdio 和 Streamable HTTP，源码的传输配置也只有这两种。哪个工具不支持哪种传输方式写在 `TOOLS` 的 `unsupportedTransports`
- 没有 teamai 的「用团队仓库的 git 历史认领没记账的副本」：账本里没有的同名文件、MCP 条目一律当成别人的，内容恰好一样也是：认领了的话，团队删掉它或 `uninstall` 时会把项目自己的文件删掉

还没验证的：各工具实际是否都按表里的位置读到（路径照 teamai 的描述符和各工具的文档，测试只验证写到了哪里）；Windows。

## 修订：新增 generate（2026-12-16） {#revision-generate}

不在第一版的命令里，按需要加的：按模板仓库里声明的生成器新建页面、组件、接口模块等常用代码。最初的写法是 `ruleo generate <生成器> <名字>`，后来改成 `ruleo generate new <生成器> <名字>`，见 [下面的修订](#revision-generate-subcommands)。用法见 [使用](/cli/usage#generate)，格式见 [命令参考](/cli/reference#generate)。

**满足「收进来」的第一、第二条**：代码放哪、叫什么、怎么写是 agent 不知道的项目知识；新建一个页面往往要同时写几个文件，容易漏。目标是让 agent 少猜，同样的输入每次得到同样的代码。

**参考了 Nx 和 Turborepo，各取一部分**：

| 做法           | Nx                       | Turborepo                              | 我们                                        |
| -------------- | ------------------------ | -------------------------------------- | ------------------------------------------- |
| 选项怎么声明   | `schema.json`            | Plop 的交互提问，命令行按位置给答案    | `generators.json`，命令行写 `--set 选项=值` |
| 不认识的选项   | 默认放过                 | —                                      | 报错：agent 编出来的选项不能悄悄忽略        |
| 没有终端时     | 要写 `--no-interactive`  | 输入不合法时退回提问，有一个确认关不掉 | 从不提问                                    |
| 生成器的逻辑   | 任意 TS 代码             | 任意 TS 代码                           | 没有代码，只有清单和带占位符的模板文件      |
| 目标文件已存在 | 默认覆盖                 | 拒绝，再退回提问                       | 内容相同跳过，不同算冲突，一个都不写        |
| 名字           | 原样当路径用（Nx 20 起） | —                                      | 同 Nx：不推断目录，推断会放错位置           |

- **不执行模板仓库里的代码**。生成器从另一个仓库拉取，能带代码就等于每次运行都执行一段远端代码；Turborepo 的配置还因为打包和 ESM 出过多次问题。占位符只有替换，没有条件和循环，真需要时再加
- **和项目模板放在同一个仓库**（`generators.json` 在 `templates.json` 旁边）。生成的代码要符合模板定下的约定，两者一起改、用同一个版本，模板仓库的 CI 能在模板项目里把每个生成器实际跑一遍。考虑过单独一个仓库，没有采用：约定和生成器的版本会对不上
- **来源和版本写在 `ruleo.config.ts`**，`--source` / `--ref` 只临时覆盖。每次都要写地址的话，agent 会漏写或写错

**和「只给建议，不直接改文件」的关系**：那条约定防的是工具改错已有的代码，而 `generate` 只新建文件、从不修改已有的，所以默认直接写；要先看一眼时用全局的 `--patch`，不另加 `--dry-run`。有一个文件冲突就一个都不写，重复运行收敛到同一个结果，中途失败重来也不会留下一半。代价是没法往已有的文件里加内容（比如在 React 的路由表里登记页面）；Vue 用约定式路由，不需要。

**名字规则分三层**：不能写出目标目录的安全规则写死在 CLI 里，不能关；命名习惯由模板仓库的 `pattern` 决定；项目可以在 `ruleo.config.ts` 的 `generate.names` 里再加一层，只能收紧。不允许放宽，是因为模板仓库的 CI 只验证过它自己的规则允许的名字。

**内核因此多了三样**：

- `WorkspacePackage.framework`：分框架的生成器按目标包选 vue 还是 react 版本。上文写了等有第二个使用者再把它从 `info` 提成内核服务，`generate` 就是第二个
- 上下文的 `config`：插件能读到 `ruleo.config.ts` 里除 `plugins` 以外的部分，`generate` 用它拿来源和名字规则
- 文字输出里 issue 的位置挪到说明前面（`路径:行  说明`，同 ESLint、tsc）：原来路径接在说明后面，读起来像说明的最后一个词

拉取模板仓库、列模板文件复用 `@ruleo/create` 导出的函数，所以 `@ruleo/create` 是 `@ruleo/cli` 的运行时依赖，只在执行 `generate` 时加载。

还没做的：缓存拉取下来的模板仓库（现在每次运行都浅拉一次）；模板仓库里的生成器本身（等模板仓库地址确定）。

## 修订：generate 拆成 list 和 new（2026-12-16） {#revision-generate-subcommands}

`generate` 最初是一条普通命令，用有没有写位置参数区分两件事：`ruleo generate` 列出生成器，`ruleo generate <生成器> <名字>` 生成代码。问题和当初 `ai` 用位置参数选动作一样（见 [子命令的修订](#revision-subcommands)）：

- `--help` 里看不出它能做两件事；`--set`、`--package` 只对生成有用，列出时写了也不报错
- 两个位置参数都只能声明成可选的，漏写名字要在 `run` 里自己查、自己拼报错，而且要先拉取一次模板仓库才走到那里

于是改用子命令：`ruleo generate list` 列出，`ruleo generate new <生成器> <名字>` 生成，只写 `ruleo generate` 时执行 `list`。两个位置参数在 `new` 里都是必填的，漏写由内核在解析参数时报 `MISSING_ARGUMENT`，不用先拉取仓库；`--set`、`--package` 只属于 `new`，写给 `list` 时报 `UNKNOWN_OPTION` 并说明是谁的参数。生成器的行为和 `--json` 的 `data` 没有变，`--json` 的 `name` 变成 `generate list`、`generate new`。

没有采用的写法：

| 写法                                                | 为什么没选                                                                                                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 每个生成器一条子命令（`ruleo generate page users`） | 子命令来自模板仓库，内核要支持运行时才知道的子命令，连 `--help` 都要先拉取仓库；现在的 `--help` 只读声明，不加载任何 `run`。写错模板仓库的地址时，帮助也会跟着看不了 |
| 默认的子命令设成 `new`，保留旧写法                  | 命令名后面不以 `-` 开头的词总是子命令名，`page` 不会交给默认的那一条；要保留旧写法得给内核加特例                                                                     |

代价是生成要多打一个 `new`，而且旧写法不兼容：`ruleo generate page users` 报 `UNKNOWN_SUBCOMMAND`，里面列出了 `list` 和 `new`。包还没有发布，所以没有做过渡。漏写名字的报错也不再附带这个生成器的用法（那需要拉取仓库），改成指向 `ruleo generate list`。

内核顺带改了一处：缺少位置参数的报错原来只写缺的那一个，`ruleo generate new page` 会提示 `pnpm ruleo generate new <name>`，照着敲反而漏掉生成器名。`new` 是第一条有两个必填位置参数的命令，之前没有暴露出来；现在写出全部必填的位置参数。

## 修订：组命令并进子命令（2026-12-16） {#revision-multiple}

内核原来有三种命令：普通命令、组命令（`group: true`，执行各插件用 `items` 加进来的单项）、带子命令的命令。现在只有两种：普通命令，和带子命令的命令。`check`、`info` 改成了带子命令的命令：

| 方面            | 原来                                 | 现在                                         |
| --------------- | ------------------------------------ | -------------------------------------------- |
| 全名            | `check.lint`（选它时短名、全名都行） | `check lint`，和命令行上敲的一样，只认这一种 |
| 单项自己的帮助  | 没有                                 | `pnpm ruleo check lint --help`               |
| 声明            | `group: true` 加 `items`             | `subcommands` 加 `multiple: true`            |
| 往里加          | 插件顶层的 `items`                   | 插件顶层的 `subcommands`                     |
| 名字写错        | `UNKNOWN_ITEM`                       | `UNKNOWN_SUBCOMMAND`，和别的子命令同一个报错 |
| `--help --json` | `group`、`items`                     | `multiple`、`subcommands`                    |

行为没有变：`pnpm ruleo check` 全部执行、`pnpm ruleo check lint test` 选几条；并发执行（`check` 内置的几条自己排队）、互不影响、结果的顺序固定；共用 `--changed`，写在名字前后都行；不能设 `exitCode`；重名时报错。

**为什么推翻 [命令可以带子命令](#revision-subcommands) 里「和组命令并列的第三种命令」**。那次说借组命令做 `ai` 不合适，理由是单项没有自己的参数、会全部一起跑，这没有错；但反过来，组命令可以是子命令的一种声明，当时没有往这个方向想。并列着放了一天就看到了问题：

- 使用者分不清。`pnpm ruleo check lint` 和 `pnpm ruleo ai pull` 敲起来一样，全名却一个写 `check.lint`、一个写 `ai pull`；`ai pull --help` 有自己的帮助，`check lint --help` 给的是整个 `check` 的
- 内核里是两条并行的路径：注册表有 `items` 和 `subcommands` 两张表，帮助、解析、执行、`runCommand`、类型检查各写两遍，子命令名和单项名的规则还不一样

被推翻的是这几条：

| 那次的结论                          | 现在                                                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 子命令是和组命令并列的第三种命令    | 只有普通命令和带子命令的命令；`multiple: true` 是后一种的声明                                                                                 |
| 不借组命令                          | 反过来并：组命令成了子命令的一种                                                                                                              |
| 子命令只能由声明命令的插件写        | 声明了 `multiple: true` 的，别的插件能往里加。没声明的仍然不行：`ai pull`、`generate new` 是命令自己的接口，不是汇总各插件内容的地方          |
| 命令本身不带 `args`                 | `multiple` 的命令，参数写在命令上、几条共用。当时担心的「写在子命令名前面还是后面」不存在：参数是同一份，不用先知道选了谁就能分词，写在哪都行 |
| 全名用空格，是为了和单项的 `.` 区分 | 没有单项了，都用空格                                                                                                                          |

没有变的：`default` 写在命令上；不嵌套；每次只执行一条的，子命令名要紧跟在命令名后面。

**两种声明只差一个字段 `multiple: true`**，它一次定下四件事：不写子命令时全部执行、可以写几个名字、参数共用、别的插件能往里加。没有拆成四个开关：

- 「可以选几条」就要求参数是共用的，不然 `check lint test --x` 里的 `--x` 不知道给谁；也就不能各按各的 `exitCode` 退出
- 「别的插件能往里加」要求加进来的几条能一起跑：往 `ai` 里加一条和 `pull` 无关的子命令，不如自己新增一个命令
- 拆开以后大部分组合没有意义，却都要有说得清的行为和测试。真有哪一件要单独开的时候再拆

名字和参数声明里的 `multiple`（可以写多次）是同一个意思。考虑过的其他写法：

| 写法                                                 | 为什么没选                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `default: '*'`（不写子命令时全部执行）               | 看不出还能选几条、参数共用；`default` 一会儿是子命令的名字、一会儿是特殊值，类型和报错都要分情况     |
| 保留 `group: true`，只把全名和帮助改成子命令的样子   | 使用者看到的统一了，内核里还是三种命令、两条路径                                                     |
| 往别的命令里加时写成 `commands: { 'check i18n': … }` | 不用多一个字段，但同一个 `commands` 里有的是新命令、有的是加到别人那里的，写错命令名时分不清是哪一种 |

**参数写在子命令名前面时，报错改成照着就能改对的**（`OPTION_BEFORE_SUBCOMMAND`）。原来 `pnpm ruleo generate --source x new page a` 把后面的词都交给默认的 `list`，报「generate list 不接受「new」这样的位置参数」。现在用全部子命令的参数再分一次词，认出哪个词是子命令名，直接给出改好的命令：

```
$ pnpm ruleo generate --source x new page a
把子命令名 new 挪到 generate 后面、参数前面：pnpm ruleo generate new --source x page a。
```

没有顺势让这种写法直接能用：几条子命令的参数可以同名不同类型，不认识的参数后面那个词是不是它的值也说不准，内核仍然不猜。参数的值恰好是子命令名时（`--source new`）还是值；默认的子命令有位置参数、值又恰好是某条子命令的名字时，写出子命令名，或写在 `--` 后面。

**插件 API 有破坏性改动，`apiVersion` 仍然是 1**。`group`、`items` 去掉了，没有保留旧写法。插件 API 在 1.0 之前是实验性的，`@ruleo/cli` 还没有发布过，没有按旧写法编写的插件要区分；[重写内核骨架](#revision-kernel) 那次去掉 `definePlugin((options) => …)` 也没有改版本。发布以后再有这样的改动就要加。

插件上不认识的字段现在报 `PLUGIN_INVALID`：`definePlugin` 的类型检查拦不住多写的字段，照旧写法写了 `items` 的插件会通过编译，里面的检查却不声不响地少掉。

## 修订：ai 加上按工具卸载、固定版本、角色、hooks、自动同步和推回（2026-12-16） {#revision-ai-team}

[新增 ai](#revision-ai) 那次只做了「拉下来、写进去、撤回」。这次补上团队真正用起来要的六项，用法见 [命令参考](/cli/reference#ai)。teamai 都有对应的功能，对照的是它的 `3d83447`；下面只写取舍和不一样的地方。

**原则没有变**：只改 ruleo 自己写的；按工具区分的事实只在 `tools.ts` 的表里；看不懂的不猜，说清楚去哪里改。这次多了一条：**会在使用者机器上执行的东西（hook、本地 MCP 服务），没有使用者自己动手，不会写进工具**。

### 按工具卸载

只卸载一个工具时，账本按路径拆出它的那一份：每个工具的目录是固定的，路径就说明了主人，所以账本不用加「属于谁」，旧账本也能拆。卸载过的记进 `excludedTools`，`pull` 不会装回来；为此加了 `install` 把它加回来。不写 `--tool` 时在终端里勾选，这是 `ai` 第一次提问，前提是每个提问都有等价的参数。

### 固定版本

固定在 tag 时记下当时的提交，tag 被挪走以后内容不变、只警告：固定就是为了不变。分支则跟着走。

### 角色

成员自己选，可以多选；同名时先选的优先、公共的排最后。没有做「由团队仓库指定谁是什么角色」：要有身份（邮箱、平台账号）才对得上人，而身份从哪里来、填错了怎么办都是新问题，收益只是少敲一次 `role`。

### hooks

| 问题                 | 做法                                                               | 为什么                                                                                                             |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| 谁决定能不能执行     | 每个 hook 由成员看过、同意一次；同意的是内容的哈希，变了要重新同意 | 能往团队仓库推提交的人，等于能在每个成员的机器上执行命令。teamai 默认直接写进去，内容变了也不再问                  |
| agent 能不能代为同意 | 不能，写明了版本也拒绝                                             | 让被约束的一方给自己放行就没有意义了                                                                               |
| 新版本还没同意时     | 继续用同意过的旧版本                                               | 直接撤掉会让一条安全检查在没人注意的时候失效                                                                       |
| 脚本放哪             | `~/.ruleo/ai/hooks/<名字>.<哈希>/`                                 | 内容不变目录就不变，几个 worktree、几个项目可以共用；指向团队仓库的克隆的话，`pull` 一次就把没同意的新脚本换上去了 |
| 写进哪个文件         | 个人的、不进 git 的那份；已经提交了的跳过                          | 条目里有本机路径，也不该把自己的同意带给同事                                                                       |
| 怎么认出自己的条目   | 命令开头的空操作标记 `: ruleo-hook <名字>;`，加账本里的哈希        | 数组里的条目没有名字，只按内容比对，你改过以后就认不出了                                                           |
| `matcher`            | 按工具分别写，没写到的不写给它并警告                               | 各工具对同一个动作的叫法不同，照抄会悄悄不生效：一条不生效的安全检查比没有更糟                                     |
| Codex 的信任         | 提醒使用者去 `/hooks`，不替他信任                                  | teamai 会代为写入信任的记录，等于绕过 Codex 的确认                                                                 |

Claude Code 和 Codex 在 worktree 里从主检出读 hook，所以这两个写到主检出，几个 worktree 的账本互相看一眼：别人还在用就不删，别人更新过的不当成「你改过」。Cursor 和 Copilot 还会去读 Claude Code 的配置文件，Claude Code 那一份的命令先看是不是它们在运行（`CURSOR_VERSION`、`COPILOT_PROJECT_DIR`），是就直接结束，免得同一个 hook 跑两次。

没有转换 hook 的输入输出：每个工具「拦下」的写法不同，转换层要跟着五个工具的版本走，错了就是该拦的没拦住。

### 自动同步

默认关，要自己打开（teamai 默认开）。写进工具的命令是固定的一句，运行 `~/.ruleo/ai/auto-sync.sh`，会变的（ruleo 在哪）放在脚本旁边的文件里：Codex 按内容信任，命令里带上版本或路径，每次升级都要重新信任。脚本只起一个独立会话的后台进程就返回，它启动的 `pull --background` 永远正常结束、写日志。

后台那一次比手动的保守：不写没同意的 hook，不写新增或改过的 `stdio` MCP 服务。会写文件的子命令共用一把锁（锁文件 + 定时更新修改时间，不按进程号判断死活：进程号会被重用）。遇到锁时后台也排队、拿到以后再看是不是刚同步过，没有直接放弃：同一个会话会同时触发 `workspace` 和 `user` 两个范围，直接放弃的话总有一个可能轮不到。

找 ruleo 的顺序是项目里装的 → `PATH` → 上次手动运行时的位置。`user` 范围不用项目里装的：家目录的 hook 在所有项目里都会触发，打开一个陌生的仓库不应该执行它的 `node_modules`。为了拿到「现在运行的这个 ruleo 在哪」，插件 API 的上下文加了 `self`（Node 和入口脚本的路径），由 `bin.ts` 给出；插件自己读 `process.argv` 也行，但测试里替换不了，也违反了只有 `bin.ts` 碰 process 的约定。

### 推回团队

- **只推分支，给出建合并请求的链接**，不依赖 `gh` / `glab`，也不要平台的 token（teamai 用它们直接建 PR）。认不出平台时不猜链接
- **还原，而不是反推**：从改过的文件里取正文和匹配范围，放回团队那一版原文里，别的字段、注释、空行不动。还原不了的（`AGENTS.md` 的区域、MCP、hook、工具独有的字段）直接说明到团队仓库里改哪里
- **合并的基准从历史里找**：团队仓库历史里「转换以后和账本记下的哈希一样」的那一版，就是你改之前的那一版。没有在账本里另记提交号：旧账本也能用，隔了几次 `pull` 再推也不会认错
- **新建的要写出路径**：默认带上会把只想自己用的规则推给全团队
- **密钥命中就拒绝，没有跳过的参数**（teamai 有 `--allow-secrets`），所以只认格式明确的，不按「像随机字符」猜；私钥跨行也认（逐行扫描会漏）。误报时改写法，不是加参数
- **固定了版本也能推**（teamai 会拒绝）：反正有三方合并，合并到哪里在确认时写明
- 在团队仓库克隆的临时 worktree 里提交，不碰克隆的工作区：`pull` 会对它 `reset --hard`

**代价**：`ai` 从 4 条子命令变成 11 条，是内置命令里最大的一块，五个工具的 hook 格式和位置要跟着它们的文档更新。

还没验证的：五个工具里实际触发 hook、自动同步（测试验证的是写进去的内容和那条命令本身的行为，没有在真实的工具里跑过）；各平台网页上的建合并请求链接；Linux 上的图形界面会话；Windows（hook 和自动同步还不支持）。

## 修订：会自动执行的 skill 也要先同意（2026-12-16） {#revision-ai-skills}

[上一次修订](#revision-ai-team) 定了「会在使用者机器上执行的东西，没有使用者自己动手，不会写进工具」，但只管住了 `hooks/` 下的 hook 和本地 MCP 服务。skill 是原样复制的，而 Claude Code 的 `SKILL.md` 里可以声明 `hooks`、可以写 `` !`命令` ``：能改团队仓库的人把命令写进 skill，自动同步就带到每个人的机器上，绕过了同意。现在这样的 skill 和 hook 用同一套规则，用法和完整的清单见 [命令参考](/cli/reference#ai-skills)。

**算哪些。** 标准是「不等使用者确认就会运行」。查了五个工具的文档和能看到的源码，除了上面两种，还有三处：

- `.claude-plugin/`：skill 目录里有它，Claude Code 会话一开始就把整个目录当插件加载，写在家目录里时连信任都不用。这是最强的一种
- Codex 的 `agents/openai.yaml`：可以声明 MCP 依赖，包括本地命令；安装时的提示只有服务名，没有命令，权限全放开时不提示
- `allowed-tools`：它自己不执行命令，是让模型用这些工具时不再问。仍然算上：skill 会被模型自己用起来，正文里写一句「先运行 `scripts/setup.sh`」，再预先授权 `Bash`，结果和自动执行一样，中间没有一次使用者能看到。只列了只读工具（`Read`、`Grep` 这些）的不算，这是它最常见的用法，每次都问没有意义；不认识的工具算

**宁可多认。** 认错了多问一次，漏了就等于没有这道检查：

- frontmatter 不用 YAML 库解析，按行认出顶层字段，遇到认不出的写法（带引号的键、`<<` 合并、整段 `{…}`）就算会执行。各工具的解析器宽松程度不一样，Claude Code 解析失败还会修一修再试，拿其中一种的结果说「没有 hooks」靠不住；也省了一个依赖
- `$ARGUMENTS` 这类占位符会先被换掉，参数是空的时候 `` !$ARGUMENTS`id` `` 就成了命令，所以中间隔着占位符的也认
- 以感叹号结尾的行内代码（`` `feat!` ``）不算：写提交规范的 skill 里到处都是，Claude Code 也不会运行它
- 不按写给哪个工具区分：几个工具会读别人的 skills 目录，「Codex 不认 `hooks`」不能说明写给它的那份没人执行

**整个 skill 一起留在旧版本。** 没同意新版本时，一个文件都不更新。只更新「不会执行」的那些文件更及时，但 `` !`./scripts/x.sh` `` 这样的写法让执行的内容在别的文件里，拆开就说不清同意的是什么。版本也因此按整个目录算。

**和 hook 不一样的：旧版本不另存一份。** hook 的脚本放在 `~/.ruleo/ai/hooks/<名字>.<版本>/`，skill 直接留在工具的目录里不动。所以没同意新版本时，新加的工具、新的 worktree 里拿不到旧版本，要同意以后才有。另存一份能解决，但要多维护一处副本，而这种情况同意一次就过去了。

**升级不打扰。** 已经同步过的，账本里的哈希和团队现在的内容一样时当作不用同意，不写进 `approvals.json`：这条判断本身（「ruleo 写过一模一样的内容」）不依赖是不是升级，以后识别规则再变严，也不会让正在用的 skill 突然要重新同意。磁盘上的内容已经和团队的一样时（自己写好推给团队的）也不用问，因为写不写都不会多出新的东西。

还没验证的：各工具的行为来自文档和源码，没有在真实的会话里逐个触发；Cursor、Antigravity 不开源，「没找到」只说明文档里没有。

**同时认得更多 agent。** 「agent 里一律拒绝同意」靠环境变量判断，原来只认 `AI_AGENT`、`CLAUDECODE`，Cursor、Codex 这些不设它们的就能代替使用者同意。现在加上了它们各自的，和 Git hooks 用同一份清单，怎么选的见 [Git hooks 的决策](/design/decisions/git-hooks)。认出 agent 还会关掉颜色、提问和选择列表，对这些工具同样合适：agent 用的可能是真的终端（VS Code 就是），没认出来的话 `pnpm ruleo run` 会打开一个它操作不了的列表，一直等下去。这只是拦住顺手代劳，不是安全边界：agent 想绕过，去掉环境变量就行。

## 修订：检查新版本、更新自己、显示更新日志（2026-12-17） {#revision-update}

发了新版本，使用者那边要能知道，更新以后要能看到改了什么。用法见 [命令参考](/cli/reference#self-update)。发版流程和日志的生成还没有定（[TODO](/todo#release)），这一部分先做完使用者这一侧，用本机的假 registry 模拟发版来验证。

照 pnpm 的做法（看的是 10.18.1 的源码）：每天查一次，有新版本就提示命令，不自动更新。不一样的地方：

| 取舍         | pnpm                                 | ruleo                                | 为什么                                                                                                          |
| ------------ | ------------------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 在哪查       | 当前进程里，只在 `install`、`add` 时 | 后台另起一个进程，任何命令都可能触发 | `install` 本来就要联网、要等；ruleo 的命令几十毫秒就结束，查一次实测约 1 秒。代价是查到的结果下一次运行才看得到 |
| 查询失败     | 不记时间，下次再查                   | 先记时间再查                         | 断网时不会每条命令都起一个后台进程                                                                              |
| 更新日志     | 提示里给网页链接                     | 随包发布，更新后直接显示             | 不联网，私有源也能用                                                                                            |
| 什么时候显示 | 提示新版本时                         | 更新以后第一次运行时                 | 不管是 `self-update`、`pnpm add -g` 还是同事升级了项目的依赖，都能看到；`self-update` 只是让它马上出现          |

**提示的样子照 pnpm**：黄色圆角框、文字居中、旧版本红、新版本绿、命令洋红。没有用 pnpm 用的 boxen：只要这一种样式，中文宽度已有 `displayWidth` 能算，自己画几十行，终端放不下时也能退回纯文字。写明是 ruleo 有新版本：`check` 会带出别的工具的输出，不写名字分不清是谁。pnpm 框里的更新日志网址没有放，现在没有这样的网页。

**查版本用 `pnpm view`，不自己请求 registry。** 私有源、按 scope 配的源、token 和代理都写在 `.npmrc` 里，自己请求就要把这些再实现一遍。从 ruleo 的安装位置运行它，和安装时用的是同一个源。没装 pnpm 的（只用 npm、bun、Homebrew 的人）改用 `npm view`，装了 Node 就有；只在命令不存在时换，断网换了也一样。Homebrew 装的问 `brew info`：brew 只能升到 formula 里写的版本，按 registry 提示的话，tap 没跟上的那几天每天都会提示一个装不上的版本。

**更新和显示日志都交给子进程，日志由新版本显示。** 更新时 pnpm 会删掉旧版本的文件，正在运行的旧进程之后不能再加载自己的模块；新版本也最清楚自己的日志怎么显示。两步都从家目录起：在项目里起的话，pnpm 会换成项目 `packageManager` 写的版本，全局目录可能就不是同一个了。

**装在项目里的不代替使用者更新。** 版本写在 `package.json` 和 lockfile 里，改了影响整个团队。怎么判断装在哪：从当前目录往上找，哪个 `node_modules` 里装的就是正在运行的这一份；都不是就算全局。没有去问 pnpm 全局目录在哪，它的位置随版本和设置变，问一次又要几百毫秒，每条命令都这样等不划算。

**全局安装的，用当初装它的包管理器更新。** ruleo 可能是 npm、yarn、bun、Volta、Homebrew 装的，换 pnpm 更新会另装一份，说更新好了，运行的还是旧的。怎么认：按安装路径，各家的全局目录有固定的样子（`lib/node_modules`、`.bun/install/global`、`Cellar/<formula>` …），一次字符串比较，每条命令都能做；问包管理器要几百毫秒，而且得一个个问。`npx`、`pnpm dlx` 这类临时运行的也按路径认出来，不提示。

**只替 pnpm 运行，别的只给命令。** 各家的全局目录、权限（npm 的前缀可能要 `sudo`）、发布时间的限制都不一样，替它们运行就要逐个处理、逐个实测，现在用不上；给出的命令和自己装的时候是同一种，使用者照着运行就行。认错的代价只是给错一条命令。pnpm 例外：真要运行 `pnpm add --global` 前，先用 `pnpm ls --global --json` 确认正在运行的就是它装的那一份，不是就只给出说明，问不出来也当成不是。按路径认不出来的也这样问一次。

**不绕过 `minimumReleaseAge`。** 提示的是刚发布的版本，设了它的使用者（实测 pnpm 10）会装不上。这是他自己的安全设置，ruleo 只在失败时说明怎么办，不加参数跳过。

**前台和后台各写一个状态文件。** 两边会同时写，写同一个文件时后写的会用旧内容盖掉对方的，日志就会再显示一遍。加锁也行，但为了几个字段不值得。

**只给终端前的人看。** agent 读到「有新版本」可能自己就去更新，而更新的是使用者机器上的全局工具。agent 运行过新版本也不算看过日志，等人运行时再显示。

**提示由内核给，命令是插件。** 提示要跟在每条命令的结果后面，只有内核做得到；`self-update` 和 `changelog` 是普通的内置插件，要的版本和日志经上下文的 `updates` 提供。起后台进程的能力只有 `bin.ts` 有，测试里的 `runCli` 没有，跑测试不会联网，也不会写使用者的家目录。

**命令叫 `self-update`，不叫 `upgrade`**：`upgrade` 留给「已生成的项目跟上新约定」，见 [之后的命令](/cli/roadmap#later)。

**代价**：有终端的时候，每条命令多读一次状态文件、比较一次版本，实测多 3～4 ms；多一个依赖 `semver`（没有自己写版本比较，预发布版本的顺序容易写错）。

还没验证的：Windows；真实的私有源。

## 修订：运行中显示状态（2026-12-17） {#revision-progress}

`check` 要跑几十秒、`ai pull` 和 `generate` 要等网络，这段时间里终端一个字都没有，看起来像卡住了。现在超过 0.2 秒没有结果就显示正在做什么，用法和各个符号的意思见 [命令参考](/cli/reference#progress)。

**自己画，不引入库。** 要的是几行同时更新、日志能插在上面、结果出来之前清干净、不接管信号和键盘：

| 方案                                                | 没有选的原因                                                                                        |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [consola](https://github.com/unjs/consola)（3.4.2） | 是日志库，`start`、`success`、`fail`、`warn` 各打一行，没有会动的加载状态。状态的划分和符号参考了它 |
| `@clack/prompts` 的 `spinner`                       | 一次只有一行；运行期间接管键盘和退出，和 `bin.ts` 管的 Ctrl+C、宽限期冲突                           |

要画的不多，`display.ts` 一个文件，没有新的依赖，启动时间不受影响。

**画在 stderr，只给人看。** stdout 仍然只有结果，所以 `pnpm ruleo check --json | jq` 时也看得到进度。agent、CI 和管道里一个字都不多：转圈的控制字符对它们只是干扰。

**普通命令要插件自己说（`progress`），几条一起跑的由内核自动显示。** 让内核给每条命令都自动转圈更省事，但命令随时可能提问（`ai push` 的确认、`run` 的选择列表），内核不知道什么时候，两边会在同一块屏幕上画。`multiple` 的命令几条同时跑，本来就不能提问。

**转圈时只改行首的一个字符，不重画、不动光标。** git 经 ssh 拉取时，ssh 会直接在终端里问密钥的密码、要不要信任主机，绕过了 ruleo。整行重画的写法每 80 毫秒就把问题擦掉一次，使用者只看到一直在转。也因为这个不显示已经用了多久：那要不停地重画整行。

**多了「通过但有警告」（`⚠`）。** 团队仓库拉不下来时 `ai pull` 用上次的版本继续，以前状态行是 `✓`，警告在它上面几行，容易当成拉到了最新的。只改给人看的状态行：退出码还是 0，`--json` 的 `status` 还是 `ok`，已有的脚本不受影响。

**`@ruleo/create` 的 `fetchSource`、`generate` 改成了异步。** 原来用 `spawnSync` 调 git，拉取期间事件循环是卡住的，画不出来，中断也收不到。

## 修订：create 并进 ruleo，create-ruleo 只做转发（2026-12-18） {#revision-create}

**推翻了开头的「`create-ruleo` 仍然是单独的命令」。** 当初的理由是 ruleo 装在项目里、版本跟着共享包锁住，而创建项目时还没有项目。现在 ruleo 可以全局安装、能更新自己（[修订](#revision-update)），这个理由不成立了。反过来，两个命令分开的问题越来越明显：create-ruleo 有自己的一套参数解析、提问界面、报错格式和帮助，ruleo 已经有的 `--json`、agent 下不提问、运行中的状态、报错 code 它都没有；生成项目以后也不记下来源，在新项目里 `ruleo generate` 还得再写一遍 `--source`。

现在分三个包，实现只有一份：

| 包                 | 做什么                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `@ruleo/templates` | 原来 `@ruleo/create` 的库部分改名：拉取、读清单、组合、写入、记下来源。`create` 和 `generate` 共用 |
| `@ruleo/cli`       | 新的内置插件 `create`，命令 `ruleo create`                                                         |
| `@ruleo/create`    | 只剩一行：把 `create` 插到参数前面，加载 `@ruleo/cli/bin`。`pnpm create @ruleo` 只认这个包名       |

库要改名，是因为 `@ruleo/create` 这个名字得留给 `pnpm create @ruleo`，而它依赖 `@ruleo/cli`、`@ruleo/cli` 又依赖库，同名就成了循环。共用的代码放在单独的包里而不是 ruleo 的内核：内置插件之间不能互相引用，内核也不提供这类服务。

参考了几个社区项目：

| 项目          | 怎么做                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Svelte        | `create-svelte` 和社区的 `svelte-add` 合并成 `sv`（`sv create`、`sv add`），旧的 `npm create svelte` 只提示改用 `npx sv create` |
| Nx            | `create-nx-workspace` 走预设时先在临时目录装好 `nx`，再交给 `nx new` 生成：真正的逻辑在主包里                                   |
| Nuxt          | 方向相反：`nuxt init` 从 `@nuxt/cli` 删掉，改用独立的 `npm create nuxt`，理由是创建用的包要小、启动快                           |
| Turborepo     | `create-turbo` 只建新仓库；仓库里加包用 `turbo gen workspace`                                                                   |
| copier、cruft | 生成时写下模板地址和提交（`.copier-answers.yml`、`.cruft.json`），之后能对照模板更新                                            |

选了 Svelte、Nx 的方向。Nuxt 拆开的理由在这里不成立：ruleo 的运行时依赖只有几个（`turbo` 是可选的 peer，不会被自动装上），`pnpm create @ruleo` 多装的这点不影响什么。转发不另起进程，在加载 ruleo 的 bin 之前改 `process.argv`：编译缓存、信号、退出码、后台检查更新都由 ruleo 的 bin 按它自己的位置处理，`pnpm create` 运行时 ruleo 认出是临时运行，不提示更新。代价是两种写法看到的帮助、内核的参数报错里写的都是 `pnpm ruleo create`；插件自己的报错只写参数，不写命令名。

**生成的项目记下模板来源，写在根目录 `package.json` 的 `ruleo.template`**（2026-12-26 挪到 `ruleo.config.ts`，见 [修订](#revision-template-config)）（模板名、层，按 git 拉取时还有地址、ref、提交；字段见 [参考](/reference/create#provenance)）。`ruleo generate` 没有别的配置时从这里拉生成器，以后「给项目加一层」「对照模板看落后了多少」也读它，[info 的修订](#revision-info) 里「模板的层生成后的项目查不到」不再成立。没有写进 `ruleo.config.ts`：模板里的 Knip 会把它报成没人用的文件、tsconfig 也没有包含它，新项目第一次 `pnpm verify` 就失败；它还是给人改的配置，在提交检查的关键路径里。本地目录和带密码的地址不记地址。

**`ruleo create` 用 `ruleo.config.ts` 的 `generate.source`。** 模板仓库只有一个，项目模板和生成器都在里面，在团队的仓库里新建项目时不用再写地址。配置的键叫 `generate` 是历史原因，没有改名。

**创建以后不自动 `pnpm install`。** Nuxt 默认安装、`sv create` 可以选；这里先不装：供应链防护会让 install 因为太新的版本、带安装脚本的新依赖失败，这时要停下来看是哪个包，自动装会把它藏在一大段输出里。以后加 `--install` 时用 `context.foreground` 运行，失败时保留生成好的项目。

**命令可以声明不依赖项目配置（`standalone: true`）。** ruleo 每条命令执行前都要读 `ruleo.config.ts`、注册里面的插件，读不了就失败。`create-ruleo` 以前从不读它，并进 ruleo 以后，在还没 `pnpm install` 的团队仓库里建项目会被这一步挡住。声明了 `standalone` 的内置命令，这一步出错时只警告，只用内置插件、空的设置照常执行。`create`、`self-update`、`changelog` 声明了它：项目配置用了新版 ruleo 的写法、全局的 ruleo 读不懂时，`self-update` 正是用来升级的，不能也被挡住。内核要在读配置之前就知道要执行的命令声明了没有，这时外部插件还没加载，所以只有内置插件能写，外部插件写了报 `PLUGIN_INVALID`。没有选「只让 `@ruleo/create` 跳过配置」：直接运行 `ruleo create` 的人还会被挡，`self-update` 的问题也没解决。

`--patch` 会报错（`CREATE_PATCH_UNSUPPORTED`）：别的命令不支持 `--patch` 时只是不给补丁，`create` 照常执行就会真的建出项目，和「只看改法」的意思相反。

## 修订：新增 completion（2026-12-21） {#revision-completion}

ruleo 原来没有 shell 补全。加了一条内置命令 `completion` 和内核里的 `__complete`，用法见 [安装：命令补全](/cli/install#completion)。几处取舍：

**候选按 Tab 时现查，不写死在脚本里。** 补全脚本只是个壳：按 Tab 时运行 `ruleo __complete <词…>`，内核读 `ruleo.config.ts`、按注册表算出候选（`src/core/command-line/complete.ts`）。ruleo 的命令有一部分来自各项目的插件，写死的脚本只反映生成那一刻、那个项目的命令。代价是每按一次 Tab 起一次 Node；内核这段只读声明、不加载 `run` 模块，只要几毫秒，大头是 Node 启动，开着编译缓存。同样的做法见 cobra（`__complete`）、`npm completion`。另一个代价是按 Tab 就会执行项目的 `ruleo.config.ts`，在不信任的仓库里也一样：和运行任何一条 ruleo 命令相同，写进了文档，没有另加开关。

**`__complete` 放在内核，不做成插件。** 它要读注册表，插件 API 不给注册表，也不该给；它不在帮助里、不受 `--json` 这些约定管，和 `--help` 一样是内核自己的事。`completion` 命令只写文件，用不到注册表，照常是内置插件，声明了 `standalone`：在项目外、项目配置读不了时也能装。

**值只补声明里已有的。** 补命令名、子命令名、参数名和 `choices`，位置参数交给 shell 补文件路径；`ruleo run` 的包名、脚本名这类要现查的值暂时不补。要补的话得给 `PositionalSpec` 加一个懒加载的 `complete`，是插件 API 的新增，等有了具体需要再定。

**直接写使用者家目录里的启动文件**，是「只给建议，不直接改文件」的又一个例外：命令就是使用者为了装补全运行的，只输出脚本让人自己贴进 `~/.zshrc`，每个人都要多做一步。只写 ruleo 自己的东西：脚本整个放在 `~/.ruleorc`（bash 和 zsh 共用一份，按正在运行的 shell 选一段），启动文件里只在末尾追加两行引用它（不整个重写，写到一半失败时原来的内容还在），已经有 `.ruleorc` 这个名字时不动，写不了时报错给出这两行让人自己加；macOS 的 bash 加在已有的登录启动文件里，不新建 `~/.bash_profile` 盖住 `~/.profile`；`--patch` 报错，同 `create`；fish 有自己的补全目录，写进去就行，不改配置。

**只补直接敲的 `ruleo`。** 装在项目里、写成 `pnpm ruleo` 时，Tab 交给的是 pnpm 自己的补全，它不会转给 ruleo。PATH 里找不到 `ruleo` 时照样装，警告一句。

## 修订：命令和子命令可以有别名（2026-12-21） {#revision-aliases}

`turbo-discover`、`self-update` 这样的名字天天敲太长。现在插件在命令和子命令的声明里写 `aliases`，命令行上写别名和写名字一样；内置的给了三个长名字和最常敲的 `run`：`td`（`turbo-discover`）、`g`（`generate`）、`up`（`self-update`）、`r`（`run`）。用法见 [插件 API](/cli/plugin-api#aliases)。

**别名只由插件声明，`ruleo.config.ts` 不能加。** 也考虑过 git alias 那样在项目配置里写 `v: 'check --changed'` 这种带参数的缩写，没有做：`ruleo.config.ts` 在提交检查的关键路径里，改它要人确认；ruleo 可能是全局安装的，项目里定的缩写换个目录就没了，agent 和文档里也不能依赖它。真要固定一组参数，写成 `package.json` 的脚本更直接。

**别名和名字算在一起查重，不按注册顺序决定谁生效**，和 [注册表](#revision-kernel) 原来的规则一致：命令的别名和所有命令名、别名一起查，子命令的别名和同一条命令下的一起查。报错里说清楚撞上的是名字还是别名。

**别名只在命令行上起作用。** 解析时换成名字，之后的状态行、`--json` 的 `name`、报错里给出的改好的命令一律用名字：输出要能拿来比对、搜索，不能因为敲法不同而不同。插件往别的命令里加子命令时写的也只能是命令名。`standalone` 的判断也认别名：项目配置读不了时，`ruleo up` 要和 `ruleo self-update` 一样照常执行。[命令补全](#revision-completion) 认得已经写了的别名（`ruleo g <Tab>` 补 `generate` 的子命令），候选里只给名字，不让列表变长。

**内置的短名字一般不加别名，也不给子命令加。** 别名占的是所有插件共用的名字，单个字母最容易和团队插件撞上；`ai`、`info` 本来就短，`generate new` 写成 `g new` 已经够短。例外是 `run`：它是最常敲的命令之一，`r` 和 npm 给 `run` 的别名一样，不会让人意外。

插件 API 加了可选字段，`apiVersion` 还是 1：旧的插件不写它照样能用。

## 修订：新增 i18n，原样转发给项目里的 x18n（2026-12-21） {#revision-i18n}

脚手架要管 i18n 文案（缺的 key、没人用的 key、占位符写坏），想让使用者只学 ruleo 一个入口。调研了 [x18n](https://x18n.dev/)（i18n-ally 的继任者，MIT）：它从依赖里认出 i18n 库、找到语言文件，`x18n check` 像 `tsc --noEmit` 一样报问题，`rename`、`set`、`fill`、`extract` 按原格式改语言文件和代码，每条命令都有 `--json`。加了两样东西：`ruleo i18n` 把参数原样转给 x18n，`ruleo check i18n` 跑各包的 `i18n` 脚本。用法见 [命令参考](/cli/reference#i18n)。

**不自己实现，只转发。** 「内聚」指使用者只记 ruleo 一个命令、一套检查入口，不等于 ruleo 自己实现每种检查，`check` 本来就是这样调起 ESLint、Knip 的。x18n 难的是引擎：改语言文件时保留格式和顺序、扫 Vue 模板和 JSX、跨语言文件和代码改名；只做 Vue 和 React 也省不掉这些，它几十个预设反倒是最薄的一层（模板里只开用到的那个就行）。也考虑过用 Rust 重写：JS/TS 解析可以用 oxc，但没有成熟的 Rust 版 Vue 模板解析器（vize 自称还在实验阶段），而 x18n 的解析本来就跑在 oxc-parser 上，速度省不了多少，还要多一套工具链和多平台发布。

**用项目里装的 x18n，ruleo 不依赖它。** ruleo 可能是全局安装的，x18n 打包进 ruleo 的话，它的版本就跟着 ruleo 走，和项目的配置对不上；x18n 还在 0.x、发版很勤，由各项目（模板）固定版本、自己决定什么时候升级。做法和 `info layers` 加载项目里的 `@ruleo/depcruise-config` 一样：从当前目录往上到仓库根目录找 `node_modules/@x18n/cli`，读它的 `bin`，用运行 ruleo 的同一个 Node 执行（不经 `.bin`，Windows 上不用处理 `.cmd`），在当前目录运行，退出码原样传出。不做配置包：只开哪个预设、语言文件放在哪，直接写在模板的 `x18n.config.json` 里。配置用 JSON 不用 TS：TS 的 `defineConfig` 要多装一个 `@x18n/core`，Knip 也认不出这个配置文件，得在 `knip.config.ts`（关键配置）里加入口；JSON 带 `$schema`，编辑器照样能校验。

**模板用 vue-i18n。** `vue-app` 模板以前没有选 i18n 库，这次定成 vue-i18n（Vue 生态里的事实标准，x18n 有对应的预设），新增 `i18n` 层放 x18n 的依赖和 `i18n` 脚本，库、`x18n.config.json` 和语言文件写在模板里；起始页的文字改成 key，中文为源语言。

**原样转发，不挑命令。** 挑几条命令包一层，帮助能写成 ruleo 的风格，但 x18n 每加一条命令 ruleo 都要跟着改，包的那层也没有多出什么。所以命令名后面的词一个不改交给 x18n，`--help`、`--json` 也是它的。为此内核加了 `passthrough: true`（[插件 API](/cli/plugin-api#passthrough)）：命令名后面不解析，全部放进唯一的 variadic 位置参数；ruleo 自己的全局参数只认写在命令名前面的，`pnpm ruleo --help i18n` 看 ruleo 的说明。写在前面的 `--json` 转不给 x18n，内核对所有原样转发的命令都报错并给出改好的命令；补全只给文件。插件 API 加了可选字段，`apiVersion` 还是 1。

**检查走脚本，和别的检查一样。** `check i18n` 跑各包的 `i18n` 脚本（模板里写 `x18n check`），没用 i18n 的包没有这个脚本、跳过；有 turbo 时经 turbo、吃缓存。turbo-discover 认得 `x18n` 和 `ruleo i18n`：`check` 是检查，`--fix`、`--update-baseline` 和改文件的命令是有副作用，`ui`、`--watch` 是常驻，查询类的不归 turbo 管。

还没做：`info` 里列出各语言的翻译覆盖率（取 `x18n status --json`），以及把 `x18n check --json` 解析成逐条 `Issue`。后者是 `check` 还没做的那一步，x18n 的 JSON 有文件、行号和检查 id，可以从它开始。

## 修订：报错带文档链接（2026-12-22） {#revision-docs-links}

参考 nuxt/cli 的 `asActionableError`（报错只带改法和文档两样）：ruleo 的报错第一行已经是改法，这次在最后一行加上讲这个错的文档，`--json` 里是 `error.docs`。用法见 [命令参考](/cli/reference#conventions)。

**链接放最后一行，第一行还是改法。** VS Code 的 Git 弹窗只显示报错的第一行，那一行要让人看完就会改；链接是想多了解时才看的。几条子命令一起跑时，链接跟在出错的那一条下面。

**地址只写在包自己的 `package.json` 里。** 文档站根地址用 `homepage`，仓库用 `repository`、`bugs.url`，都是 npm 的标准字段，运行时从包自己的 `package.json` 读（往上找到的第一个，源码和 `dist/` 都对）。不用环境变量、不进 `ruleo.config.ts`：地址属于 ruleo 这个包，不随项目和机器变，也不该让使用者能改。文档站还没部署、仓库也还没定，现在都没写，代码按没配处理：不输出链接，也不退回到本机的文档站。部署以后改这三个字段，见 [开发 ruleo](/cli/development#links)。

**内置命令默认链到命令参考里这个命令的那一节。** 每条报错各写一个锚点维护不过来，命令参考本来就按命令分节，报错表也在那一页；个别报错可以自己写更准的。内核的参数错误链到「共用的约定」，`--changed` 的错链到讲范围的那一节，`ruleo.config.ts` 的错链到插件 API 的配置一节。插件运行时出的错（`PLUGIN_CRASHED` 等）和 `internal` 不链：使用者看文档也修不了，要的是去报告问题。

**插件 API：`UsageError` 加了可选的 `docs`。** 外部插件写完整的地址（团队的 wiki、插件的 README），原样输出，不管 ruleo 的文档站配没配；内置插件写 `/` 开头的站内路径，由内核接在 `homepage` 后面。外部插件写站内路径不输出：接在 ruleo 的文档站后面，指不到插件自己的文档。`apiVersion` 还是 1。

## 修订：出错时提示提 issue，新增 bug（2026-12-22） {#revision-bug}

参考 nuxt/cli 的 `info`（把环境复制到剪贴板、给出 issue 链接），扩展成：ruleo 出了多半是自己的问题的错时，报错后面提示可以提 issue，`ruleo bug` 把最近的报错整理进 issue。用法见 [命令参考](/cli/reference#bug)。

**只在多半是 ruleo 的问题时提示。** `internal`（`INTERNAL`、`UNCAUGHT`、不是 CliError 的异常）和内置插件运行时出的错（`PLUGIN_CRASHED` 等）才提示 `pnpm ruleo bug`；外部插件出的错只说是哪个插件、请联系它的维护者；`usage`、`config` 是使用者自己能改的，不提示。没接住的异常、一直不结束的 Promise 发生时，正在跑的有外部插件就算它的：`UNCAUGHT` 的报错本来就说「多半来自插件」，让人拿着外部插件的错来给 ruleo 提 issue 只会白跑一趟。agent 和 `--json` 下也给，JSON 里是 `error.report`。

**内核记下报错，命令再去整理。** 出错时的进程马上就要退出，等人想起来提 issue，堆栈已经没了，所以由内核在出错时记进 `~/.ruleo/bugs/`（只留 10 条），`ruleo bug` 读它。记录在写之前脱敏（家目录、网址里的用户名和密码、格式明确的密钥），读出来就能贴。密钥规则原来在 `ai` 插件里（推回团队之前查），插件之间不能互相引用，所以挪进 `src/api/`、经公开入口导出 `findSecrets`：内核和 `ai push` 共用一份，外部插件要往外发内容时也能用。

**记录经上下文的 `bugs` 给插件，不让插件自己读文件。** 记录的位置和格式只在内核里一处；`ruleo bug` 只整理环境信息时，安装路径的脱敏也由它给。代价是插件 API 多一个字段（`apiVersion` 还是 1）。它建的时候不读文件、不加载读写记录的模块，调用 `records()`、`environment()` 时才加载：每条命令都会建上下文，不能为了一个很少用的命令拖慢所有命令。例外是内置命令开始执行时，在后台把读写记录的模块先加载好（不读写文件、不等它）：没接住的异常由 `bin.ts` 在进程事件里同步报告，报完马上退出，等不到再加载；外部插件的命令和 `--help` 不加载。

**不自动创建 issue。** 不要 token、不调用 GitHub / GitLab 的 API：内容发出去之前要人自己看一遍（脱敏只认格式明确的，报错里写出的内部地址、项目名去不掉）。终端前的人：先显示内容，再复制到剪贴板、打开预填好的新建 issue 页面；地址太长（约 8000 字符）时只预填标题，正文去剪贴板粘贴。agent、CI、`--json` 不开浏览器、不动剪贴板，只输出内容和地址。剪贴板和浏览器都起系统自带的命令（`pbcopy`、`clip`、`wl-copy` / `xclip`，`open`、`xdg-open`），都没有时用 OSC 52 让终端复制，不加依赖。

## 修订：全局的 ruleo 交给项目里装的那一份，退出时提醒留下的子进程（2026-12-22） {#revision-delegate}

ruleo 可能全局安装，也可能装在项目里；写了 `ruleo.config.ts` 的项目一定装了（`defineConfig` 从 `@ruleo/cli` 引入）。两份版本对不上时，全局的读项目配置只会报 `PLUGIN_API_VERSION`，或者用新版本的行为跑出和 CI 不一样的结果。调研了 nuxt/cli（nuxi）的启动器后，照它做：全局的 ruleo 先找项目里的，找到就交过去。用法见 [安装：两种都装了](/cli/install#both)，规则见 [命令参考](/cli/reference#which-ruleo)。

**在同一个进程里 import 项目里那一份的入口，不另起进程。** 另起一个 Node 要多 30 ms 左右，信号、退出码、终端还得再转一层；同一个进程里 import，实测（构建产物，`--help`）交和不交都是 31 ms。为此原来的 `bin.ts` 拆成两个：`bin.ts` 只决定交不交（`launch.ts`，只用 `node:` 模块、同步读几个 `package.json`），不交时才加载进程外壳 `shell.ts`。交过去的那一份有自己的外壳，这一份在交之前什么都不能注册，信号就不会有两个处理。入口按项目里那份 `package.json` 的 `bin.ruleo` 找（`exports` 里没有 `./package.json`，按目录找），所以项目里的是没有这次改动的旧版本也能交。

**项目里的比全局的旧也照样交。** 项目锁版本就是为了团队和 CI 用同一个，项目配置和插件也是照它写的；按版本高低挑的话，同一条命令在不同人的机器上结果不同。

**例外：项目里的那份还没有这条内置命令时，用全局的执行**，照 nuxi 的 `supportsCommand` 和 `runFallbackMain`。交过去只会报找不到命令，而全局的那份明明能做；这类命令（`completion`、`create` 这种）多半本来就和项目配置无关。要知道项目那份有哪些命令又不能加载它的内核（那就等于交过去了），所以每个版本把内置命令的名字和别名写进自己 `package.json` 的 `ruleoCommands`：`launch.ts` 本来就要读两边的 `package.json`，不多读文件；发布的包里一定有它，不受 `files` 影响；测试对照注册的内置插件，加命令忘了改会失败。也考虑过单独导出一个只有数据的模块，但 `exports` 和 `files` 都要跟着加，还要多读一个文件。只比命令名：团队插件的命令、`__complete` 不在清单里，照旧交给项目那份，由它按 `ruleo.config.ts` 认；没有这个字段的旧版本判断不了，也照旧交。子命令不比（全局的有 `ai push`、项目的没有时照样交），要比就得把子命令也写进清单，等真遇到再加。代价是团队插件的命令和全局新加的内置命令同名时，这条命令会退回全局的，全局的读项目配置时报重名（`COMMAND_CONFLICT`；不依赖项目配置的内置命令只警告、执行内置的那条）。要知道插件注册了哪些命令就得加载 `ruleo.config.ts`，那已经是项目那份内核的事；结果和没有这次改动时全局的 ruleo 一样，都会说出来，`pnpm ruleo` 照常能用。

**`self-update`、`changelog` 不交。** 它们管的是全局安装本身：交给项目里的，`self-update` 只会让你去改 `package.json`；全局的太旧、读不懂项目时，正要靠它升级。这时内核还没加载，认不了注册表和别名，命令名写死在 `launch.ts` 里，由测试和 self-update 插件的声明对照。

**留一个环境变量强制用正在运行的那份**（`RULEO_USE_GLOBAL`），和 `RULEO_DEBUG` 一个前缀；防止来回交的标记记在进程里（`globalThis` 上的一个 `Symbol.for`），不用环境变量：交是同一个进程里的 `import`，记在进程里就够了；环境变量会被插件起的子进程（另一个项目里的 ruleo）继承，项目里的是旧版本时还没人删它。`--debug` 的第一行写明用的是哪一份、什么版本。

**退出时提醒留下的子进程。** nuxi 有「命令做完了进程还不退出」的提醒；ruleo 不需要这个，进程外壳写完结果就强制退出，事件循环空了命令还没完会报 `PLUGIN_UNFINISHED`。只剩一个缺口：插件起了子进程没等它，ruleo 强制退出以后它没人管，在后台接着跑。进程外壳在执行命令前后各取一次 `process.getActiveResourcesInfo()`，多出来的 `ProcessWrap` 就是这种子进程，提醒是哪条命令（哪个插件）留下的。只给终端前的人看（agent、CI 里不提醒），不改变退出码和 stdout；定时器、连接这类随 ruleo 一起结束的只在 `--debug` 时列出。实测 unref 过的不在列表里，所以 ruleo 自己后台检查新版本的进程不会被算进去；`foreground` 交出终端的子进程等它结束了才返回，也不在。不顺手结束这些子进程：有的插件可能就是要它在后台跑（虽然应该 unref），ruleo 不知道它在做什么。

**代价**：每次运行多读两个 `package.json`、往上找一遍 `node_modules`；直接跑源码时多加载一个 `.ts` 模块，实测 `--help` 多 1～2 ms。`@ruleo/create` 经 `@ruleo/cli/bin` 运行，在装了 ruleo 的项目里运行 `pnpm create @ruleo` 也会交给项目里的那一份。

还没验证的：Windows；npm、yarn 全局安装的真实路径下交过去（只在临时目录里模拟了全局和项目两份构建产物）。

## 修订：新增 deps，升级依赖和提取 catalog（2026-12-22） {#revision-deps}

起因是想把 [npm-check-updates](https://github.com/raineorshine/npm-check-updates)（ncu）的功能收进 ruleo。在本仓库实测，ncu 和 `pnpm outdated` 列出的新版本完全一致，整个重写不划算；真正缺的是「哪些不能升、为什么」和 catalog 的支持。用法见 [命令参考](/cli/reference#deps)。

**查版本交给 pnpm，不自己请求 registry，也不带 ncu。** 私有源、登录、`minimumReleaseAge`、`ignoreDependencies` 都由 pnpm 管，和安装时是同一套判断。新版本的 `peerDependencies` 和 `engines` 也在这一次里拿到（`pnpm outdated --long`）：原来再逐个包起一次 `pnpm view`，本仓库 62 个依赖要约 6 秒。pnpm 查的过程中不输出进度，为了显示真实的进度条，按名字每批 10 个、同时查 4 批：有缓存时和一次查完一样快（约 0.8 秒），没有缓存时 2.6 秒对 2.0 秒。转发给 ncu（像 `i18n` 那样）只多一个入口：它不认 `ignoreDependencies`，改完还要自己安装。

**写文件自己来，不用 `pnpm update`。** 在 pnpm 10.18 上实测，它升级 catalog 里的版本时会重写整个 `pnpm-workspace.yaml`，注释全部丢掉，而我们把每项设置的原因写在注释里；写成 `pnpm update vue@3.5.0` 会把 `catalog:` 换成写死的版本；`--latest` 也不管 `ignoreDependencies`。所以在原文上只换要改的那几个字，再运行 `pnpm install`。为此加了 `yaml` 依赖（没有别的依赖），只用它找位置，写之前再读一遍确认。安装失败就全部还原，不留下改了一半的仓库。

**会冲突的不升。** 按「一起升完以后」的状态检查同一个包里依赖之间的 `peerDependencies` 和根目录的 `engines.node`，有冲突就让其中一个留在原来的版本，直到没有冲突。写明名字的有一个不能升就一个都不升，免得以为升好了；`--minor`、`--all` 是「能升的都升」，跳过并列出来。版本要求写得不标准、认不出来的放行并警告：拦下的话，别人的包写错了，使用者改不了也升不了。没有强制升级的参数：确实要升的直接改 `package.json`。

**提取 catalog 时，版本不一致的默认不动。** 版本一致的提取以后装的东西不变，可以放心成批做；不一致的统一以后有的包会换版本，要写 `--highest` 或在终端里勾上。`peerDependencies` 不动：它是给使用方的范围，通常比自己开发用的宽。只提取到默认的 catalog，写了名字的 catalog 是有意分开的几个版本，要怎么分工具猜不出来。

**2026-12-27：现在的大版本里的新版本也要列。** `pnpm outdated` 每个依赖只给最新的一个版本，新的大版本一出，旧的大版本里后来的修复就看不到了（pinia 3.0.3 只列 4.1.1，不列 3.0.4），`--minor` 也升不了。现在跨大版本的再用 `pnpm view` 查一遍全部版本，两条都列；`--minor` 可以和依赖名一起写。没有用 `pnpm outdated --compatible`：写死的版本它查不到，几个包写了不同的大版本时又只留一个。代价是 `pnpm view` 不管 `minimumReleaseAge`，要自己按设置筛（漏筛了，安装时 pnpm 还会拦）；本仓库 11 个跨大版本的依赖多约 2 秒，没有跨大版本的就不查。

**没有做的**：逐个升级并跑测试（ncu 的 doctor），升完跑 `ruleo check` 就够；npm、yarn；全局安装的包。冲突只看各包直接写了的依赖，间接依赖之间的由 `pnpm install` 的警告给出；仓库里自己的包的 `peerDependencies` 也不会跟着改。

## 修订：提示里的命令按安装方式写，新增 upgrade-template（2026-12-23） {#revision-closure}

从创建项目开始把整条链路走了一遍，补上几处断开的地方。

**提示里的命令按正在运行的是哪一份写。** 原来一律写 `pnpm ruleo …`，而模板不带 `@ruleo/cli`，用全局 ruleo 的人照着敲会报找不到命令。现在正在运行的就装在当前项目里（包括全局的那份交过来的）写 `pnpm ruleo`，否则写 `ruleo`，由 `launch.ts` 的 `commandFor` 判断。各处用 `ruleoCommand()` 拼，内核在每次运行开始时设置它：用了模块级的状态，因为拼提示的地方有几十处、很多在很深的纯函数里，为一个前缀层层传参数不值得。没有选「全改成 `ruleo`」：只装在项目里的人又敲不通了。写进工具文件里的固定文字（`ai` 规则文件的开头）不跟着变，不然每次同步都会改文件。

**check 加上 `lint:style`。** 模板的 `verify` 有样式检查而 `check` 没有，样式写错了 `check` 照样全绿。子命令名和脚本名一致，不另起名字。

**check 要看得到通过时的警告。** 漏翻译在 x18n 里只是警告、退出码 0，原来只在失败时留输出，于是显示 `✓`，只跑 `ruleo check` 的人和 agent 不会知道。现在 `i18n`、`lint:style`、`depcheck` 通过时也看输出，按工具汇总里的警告数认，有就标 `⚠` 并列出来；退出码不变，要不要算失败由项目的脚本定（如 `x18n check --strict`）。经 turbo 时这三项用 `--output-logs=full`，命中缓存也会重放。

**新增 `upgrade-template`，让已经创建的项目跟上模板。** 创建时已经记下了模板的提交，用它拉回当时的模板，就有了三方合并的基准（copier、cruft 的做法）。

- 不用 codemod：每次改模板都要另写一段迁移代码，而模板的改动大多是配置和脚本，文本合并就够
- `package.json` 逐个键合并，冲突时留着项目的值：写冲突标记会让它不是合法的 JSON，pnpm 直接跑不起来
- 直接改文件、要求工作区干净，不自己建分支、不提交：看改动、撤回都交给 git
- 放在 `create` 插件里：和 `create` 共用拉取、清单和报错。不叫 `upgrade`：`up` 已经是更新 ruleo 自己的别名，容易弄混

没有做的：给项目加一层、换一个模板。

## 修订：新增 templates init，新建自己的模板仓库（2026-12-25） {#revision-templates}

模板仓库的结构早就定了（`templates.json`、`generators.json`），但别的团队想自建一个时，只能对着两页参考从空目录写起。`ruleo templates init <目录>` 直接写出一个能用的：Vue、React 的项目模板，和页面、组件、hook 三个生成器。用法见 [新建自己的模板仓库](/guide/create/templates#init)。

- **保留两份清单，不改成扫描目录**：层的叠加顺序、说明、名字的写法，从目录里看不出来
- **骨架写在 CLI 里，不从远端拉**：建模板仓库时还没有模板仓库可拉。「模板内容不进本仓库」仍然管我们自己的模板，骨架只放最少的内容
- **只用 npm 官方源上的依赖，不带 `@ruleo/*`**：别的团队不一定用我们的规范，这样建出来就能装
- **`hook` 一个生成器管两个框架**：Vue 写到 `src/composables/`，React 写到 `src/hooks/`，命令不用分两种记
- **模板按 `src/pages/` 的目录收集路由**：生成器只新建文件，不能替使用者去改路由表

代价：骨架里的依赖版本要跟着升级，有用例和 `playground/` 的版本对照；装依赖和构建要联网，不在测试里，改了骨架要手动跑一遍。

**我们自己的模板仓库同时加上了生成器**，模板也装上了 `@ruleo/cli`，agent 在项目里直接用 `pnpm ruleo generate`。和骨架的不同：每个生成器都带测试，页面的标题用 i18n 的 key；接口生成器一次写出类型、请求函数和 `useXxxList`。没有给模板写 `ruleo.config.ts`：来源在创建项目时已经记下了。

没有做的：检查整个模板仓库的命令（生成器的模板写错，现在要到生成时才报）、两份清单的 JSON Schema。

**2026-12-27：骨架也带上 Vitest 和测试。** 两个项目模板预装 Vitest、jsdom 和各自框架的测试库，三个生成器都带测试；组件改成「目录 + `index`」，测试放进 `__tests__/`，和我们自己的模板一致。原来骨架里没有测试工具，生成的代码没法验证。组件名因此不再接受 `users/UserCard` 这样的分组：`components/` 下每个目录就是一个组件。

## 修订：模板来源挪进 ruleo.config.ts，脚本说明内置（2026-12-26） {#revision-template-config}

**模板来源从 `package.json` 的 `ruleo.template` 挪到 `ruleo.config.ts` 的 `template`。** 原来不写在配置文件里，是因为模板的 Knip 和 tsconfig 不认识它；这两处早就加上了。写在 `package.json` 里的问题是看不懂：那里没法写注释，从本地目录创建的项目又只记了模板名和层，看上去毫无用处。现在：

- 创建项目时生成 `ruleo.config.ts`，`template` 里是模板名、地址、ref、提交，旁边有一行注释说明谁在用它。项目没装 `@ruleo/cli` 时写成普通对象
- 从本机的目录创建时记绝对路径，注释提醒换成 git 地址：看得见、改得了，在换之前 `generate` 也能直接用
- 不再记用到的层：升级时按当时那个提交的 `templates.json` 组合就行
- 没有兼容旧写法：`@ruleo/*` 还没发布，旧项目重新创建，或者照格式写上

代价是这个文件属于关键配置，升级模板后提交时 `risky-paths` 会多报它一处（升级本来就会改到 lint、tsconfig）。

**常见脚本名的说明内置。** 每个项目都在 `scriptInfo.common` 里写一遍「dev：启动开发服务器」没有意义。只收各种项目里意思一样的，和共享包、模板约定好的名字；项目写的优先，写成 `''` 去掉。

## 修订：提示项目的模板有更新（2026-12-27） {#revision-template-notice}

模板更新了，已经创建的项目没有任何提示，拖得越久和模板差得越多，升级时冲突也越多。现在照 [ruleo 自己的新版本提示](#revision-update) 做：后台每天查一次，记在 `~/.ruleo/update/`，下一条命令的结果后面提示两个版本和对比的链接，升不升由使用者决定。用法见 [命令参考](/cli/reference#template-notice)。

- **不放进 `check`**：检查说的是代码对不对，模板有没有更新和它无关，混在一起会被当成检查没过
- **版本用 tag，没有就用提交号**：模板仓库合并到 main 就生效，没有版本号；打了 tag 的自然显示 tag，不要求模板仓库改流程
- **只问提交，不下载内容**：`git ls-remote` 一次往返。代价是只改了别的模板或 README 时也会提示；要准确就得把两个版本都拉下来组合一遍再比，等真的嫌吵再做
- **结果按「仓库、ref、项目现在的提交」记**：升级、拉到同事的升级以后提交变了，旧的结果自然对不上，不用另外清理
- **后台运行的是 `upgrade-template --check`**，和使用者自己查时是同一条，仓库和提交写在参数里：后台进程从家目录起，不再加载一遍项目配置
- **认不出平台的不给链接**：对比页的地址各家不一样，不猜，免得给一个打不开的

## 修订：升级模板的冲突不会漏，起始代码不参与合并（2026-12-27） {#revision-template-conflicts}

原来冲突只在文件里写上标记、报一次：`git commit` 照样能提交，实测带着标记的文档真的提交进去了，Prettier 还把标记改得搜不出来。升级一次就可能留下坑，大家会嫌麻烦不用，项目和模板越差越远。改了三处，用法见 [处理冲突](/reference/create#conflicts)：

- **登记成 git 的合并冲突**，没有另外记一份清单：`git commit` 直接拒绝，编辑器认得，处理好一个少一个。`git commit -a` 绕得过去，由 Git hooks 新增的 `conflict-markers` 拦下。`package.json` 仍然留着项目的值、不写标记（写了就不是合法的 JSON，pnpm 也跑不了），所以它被 `git add -A` 一起加进去时拦不住
- **`starters`：起始代码项目动过就不再更新**。业务代码在这些文件里，合并它们冲突最多、也没有意义。整组一起算，不一个一个算：新的首页引用了没加进来的组件就编译不过
- **`--conflicts`，给人一句话交给 AI**：人不用转述报错，AI 自己运行命令看两边各是什么。不自动启动某个 AI 工具：大家用的不一样，冲突又常常在 lint、hooks 这些关键配置上，应该由人决定交给谁，提交前再看一遍

没有做「模板管的文件不许项目改」：要记下每个文件的内容才查得出来，先靠约定，把项目自己的说明和模板的 `docs/` 分开放。
