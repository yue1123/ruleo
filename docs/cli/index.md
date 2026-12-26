# ruleo：命令行

`ruleo` 是 `@ruleo/cli` 提供的命令，把项目里常用的事收进一个入口：跑检查、看项目结构、创建项目、生成代码、同步团队的 AI 配置。每个命令都能输出 JSON，报错的第一行就是改法，人和 agent 用的是同一套。

```sh
pnpm ruleo check --changed    # 只查这次改动影响到的包
pnpm ruleo info layers        # 代码按什么分层、每层放哪
pnpm ruleo --help             # 全部命令
```

## 有哪些命令 {#commands}

| 命令               | 做什么                                                                                                 | 什么时候用                             | 详细                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------- |
| `check`            | 一次跑完类型检查、lint、样式检查、依赖检查、Knip、测试、i18n 文案和 turbo 配置检查，结果统一成一种格式 | 改完代码；`--changed` 只查改动影响到的 | [使用](./usage#check)、[参考](./reference#check)                    |
| `info`             | 描述项目：仓库形态、每个包的框架和脚本、分层表、目录约定                                               | 动手之前想知道代码该放哪               | [使用](./usage#info)、[参考](./reference#info)                      |
| `turbo-discover`   | 扫描所有包的脚本，报告哪些该放进 turbo、哪些配错了，`--patch` 给出改法                                 | 新增或改了 `package.json` 的脚本以后   | [Monorepo：turbo-discover](/guide/turbo)                            |
| `run`              | 列出各包的脚本，搜索、选一个运行；也可以直接写包和脚本                                                 | 记不住某个包有哪些脚本                 | [使用](./usage#run)、[参考](./reference#run)                        |
| `deps`             | 列出可以升级的依赖、不能升的写明原因；升级；把几个包共用的依赖提取到 catalog                           | 定期升级依赖；几个包重复写同一个版本   | [使用](./usage#deps)、[参考](./reference#deps)                      |
| `i18n`             | 把参数原样转给项目里装的 x18n：查 key、改名、补齐、翻译 i18n 文案                                      | 要查或改语言文件里的文案               | [参考](./reference#i18n)                                            |
| `create`           | 从模板仓库创建项目，lint、检查、hooks、测试都已配好；`pnpm create @ruleo` 跑的也是它                   | 新建项目                               | [创建项目](/guide/create/)、[参考](/reference/create)               |
| `upgrade-template` | 让已经创建的项目跟上新的模板：三方合并，两边都改过的报出来                                             | 模板仓库有了更新                       | [使用](/guide/create/#upgrade)、[参考](/reference/create#upgrade)   |
| `generate`         | 按模板仓库里的生成器新建页面、组件等代码；只新建文件，有冲突时一个都不写                               | 要写一类有固定写法的代码               | [使用](./usage#generate)、[参考](./reference#generate)              |
| `templates`        | 新建自己的模板仓库，带能直接用的项目模板和生成器，给 `create`、`generate` 用                           | 团队要维护自己的模板和生成器           | [使用](/guide/create/templates#init)、[参考](./reference#templates) |
| `ai`               | 把团队仓库里的 rules、skills、MCP 和 hooks 同步进 Claude Code、Cursor 等 AI 工具，也能推回             | 团队有一份共用的 AI 配置               | [使用](./usage#ai)、[参考](./reference#ai)                          |
| `self-update`      | 更新 ruleo 自己（pnpm 全局安装的直接更新，别的安装方式给出命令）                                       | 提示有新版本时                         | [更新](./install#update)、[参考](./reference#self-update)           |
| `changelog`        | 看 ruleo 的更新日志，不联网                                                                            | 想知道某个版本改了什么                 | [参考](./reference#changelog)                                       |
| `completion`       | 装上 shell 的命令补全（zsh、bash、fish），之后按 Tab 补命令、子命令和参数                              | 全局装了 ruleo 以后，装一次            | [安装](./install#completion)、[参考](./reference#completion)        |
| `bug`              | 把 ruleo 最近出的错整理成 issue：复制内容，打开预填好的新建 issue 页面                                 | 报错里提示运行 `ruleo bug` 时          | [参考](./reference#bug)                                             |

有的命令下面还有子命令，写成 `命令 子命令`：

| 命令        | 子命令                                                                                                   | 不写子命令时     |
| ----------- | -------------------------------------------------------------------------------------------------------- | ---------------- |
| `check`     | `typecheck`、`lint`、`lint:style`、`depcheck`、`knip`、`test`、`i18n`、`turbo`，可以写几个               | 全部执行         |
| `info`      | `project`、`layers`，可以写几个                                                                          | 全部执行         |
| `deps`      | `list`、`update`、`catalog`                                                                              | 执行 `list`      |
| `generate`  | `list`、`new`                                                                                            | 执行 `list`      |
| `templates` | `init`                                                                                                   | 报错，要写子命令 |
| `ai`        | `init`、`pull`、`status`、`push`、`approve`、`auto-sync`、`role`、`pin`、`unpin`、`install`、`uninstall` | 执行 `status`    |

长名字和最常敲的命令有别名：`turbo-discover` 可以写成 `td`，`generate` 写成 `g`，`self-update` 写成 `up`，`run` 写成 `r`，`bug` 写成 `issue`，如 `pnpm ruleo g new page Foo`、`pnpm ruleo r cli test`。`pnpm ruleo --help` 里别名跟在名字后面。

团队还可以用插件加自己的命令，或者往 `check`、`info` 里加子命令，见 [写一个插件](./plugins)。命令列表以 `pnpm ruleo --help` 为准：插件加的也列在里面，每条后面的括号是它来自哪个插件。

## 怎么调用 {#invoke}

| ruleo 装在哪 | 怎么写                                     |
| ------------ | ------------------------------------------ |
| 项目里       | `pnpm ruleo <命令>`                        |
| 全局         | `ruleo <命令>`                             |
| 脚本里       | `package.json` 的脚本直接写 `ruleo <命令>` |

两种安装方式的区别、怎么卸载和更新，见 [安装、卸载和更新](./install)。

每个命令都认这几个全局参数：

| 全局参数       | 作用                                                                           |
| -------------- | ------------------------------------------------------------------------------ |
| `--help`、`-h` | 帮助：`pnpm ruleo --help` 列出命令，`pnpm ruleo check --help` 看一个命令的参数 |
| `--json`       | stdout 上只有一份 JSON，报错也是                                               |
| `--patch`      | 只输出各项给出的改法（git diff），可以交给 `git apply`                         |
| `--debug`      | 在 stderr 打印每一步做了什么、花了多久，报错带堆栈                             |

退出码：`0` 通过，`1` 发现了问题，`2` 命令本身出错（参数、配置写错）。完整的约定见 [参考：所有命令共用的约定](./reference#conventions)。

## 这个栏目里有什么 {#pages}

| 你想做什么                               | 看哪页                        |
| ---------------------------------------- | ----------------------------- |
| 装上 ruleo，或者卸载、更新它             | [安装、卸载和更新](./install) |
| 学会用每个命令                           | [使用](./usage)               |
| 查一个参数、`--json` 的字段、报错的 code | [命令参考](./reference)       |
| 给团队加一个命令或一项检查               | [写一个插件](./plugins)       |
| 查插件能拿到什么、`@ruleo/cli` 导出什么  | [插件 API](./plugin-api)      |
| 改 ruleo 本身                            | [开发 ruleo](./development)   |
| 看还有什么没做                           | [实施方案](./roadmap)         |

为什么做成一个 CLI、为什么内置功能也用插件实现，见 [架构决策：ruleo CLI](/design/decisions/ruleo-cli)。
