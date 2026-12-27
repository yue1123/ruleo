# 安装、卸载和更新

`ruleo` 可以装在项目里，也可以全局安装。这一页讲两种装法各自怎么装、怎么卸干净、怎么更新。

```sh
pnpm add -D @ruleo/cli    # 装在项目里，用 pnpm ruleo <命令>
pnpm add -g @ruleo/cli    # 全局安装，用 ruleo <命令>
```

::: warning 共享包还没有发布
`@ruleo/*`（包括 `@ruleo/cli`）还没有发布到包注册表，上面的命令现在装不上。现在要用，直接运行 ruleo 仓库里的源码，见 [发布之前怎么用](#before-publish)。
:::

## 准备 {#requirements}

Node 22.22.2+、24.15+ 或 26+（不支持 23、25），pnpm。装法见 [快速开始：准备](/guide/getting-started#requirements)。

## 安装 {#install}

### 装在哪 {#where}

|                  | 装在项目里                                             | 全局安装                                    |
| ---------------- | ------------------------------------------------------ | ------------------------------------------- |
| 怎么调用         | `pnpm ruleo <命令>`                                    | `ruleo <命令>`                              |
| 版本             | 写在 `package.json` 和 lockfile 里，团队和 CI 用同一个 | 每台机器各管各的                            |
| 在项目外能不能用 | 不能                                                   | 能：`ruleo create`、`ruleo ai --scope user` |
| 适合             | 检查要进 CI、项目有 `ruleo.config.ts` 和插件           | 创建项目、给自己所有项目同步 AI 配置        |

ruleo 的报错、帮助里给出的命令按正在运行的是哪一份写：项目里的写 `pnpm ruleo …`，全局的写 `ruleo …`，照着复制就能运行。文档统一写 `pnpm ruleo`，只有全局安装时去掉 `pnpm`。

两种可以同时装：在装了 ruleo 的项目里，`pnpm ruleo` 和全局的 `ruleo` 跑的都是项目里的那份，见 [两种都装了](#both)。

### 装在项目里 {#project}

```sh
pnpm add -D @ruleo/cli      # 单包项目
pnpm add -Dw @ruleo/cli     # monorepo，装在根目录
```

装好以后看一眼命令列表：

```sh
pnpm ruleo --help
```

`package.json` 的脚本里直接写 `ruleo <命令>`，不用带 `pnpm`：

```json
{
  "scripts": {
    "turbo:check": "ruleo turbo-discover --check"
  }
}
```

用了 Turborepo 的项目，`check` 和 `turbo-discover` 用的是项目里装的 turbo；没装 turbo 的项目不用为了 ruleo 去装。

### 全局安装 {#global}

```sh
pnpm add -g @ruleo/cli
ruleo --help
```

`ru` 是 `ruleo` 的简称，装好就能用，`ru check` 和 `ruleo check` 一样；文档里都写全称。

用 npm、yarn、bun、Volta 装也可以，命令一样能用；[更新](#update) 时 ruleo 会按你当初的安装方式给出对应的命令。

::: warning 项目有 ruleo.config.ts 时，项目里也要装
`ruleo.config.ts` 第一行是 `import { defineConfig } from '@ruleo/cli'`，这个包是从项目的 `node_modules` 里找的。项目里没装时，全局的 `ruleo` 读不了配置：

```
修正 /…/my-app/ruleo.config.ts 里的错误后重试：Cannot find package '@ruleo/cli' imported from /…/my-app/ruleo.config.ts
```

`create`、`self-update`、`changelog`、`completion` 不依赖项目配置，这时只警告、照常执行。
:::

### 两种都装了 {#both}

在装了 ruleo 的项目里（当前目录往上哪一级的 `node_modules` 里有 `@ruleo/cli` 就算），全局的 `ruleo` 把命令交给项目里的那一份执行，和敲 `pnpm ruleo` 一样：

```
$ ruleo check --debug
[ruleo] 用项目里装的 ruleo 1.2.0（/…/my-app/node_modules/@ruleo/cli），不用正在运行的 1.3.0（/…/pnpm/global/5/.pnpm/@ruleo+cli@1.3.0/node_modules/@ruleo/cli）
…
```

- 项目里的比全局的旧也照样交：版本由项目锁定，团队和 CI 用的是它，项目的 `ruleo.config.ts` 和插件也是照它写的。新版本的提示也按项目里的那份给，让你在项目里运行 `pnpm update`
- 例外是项目里的那份太旧、还没有这条内置命令（比如全局的新加了 `completion`）：这条命令用全局的执行，不然交过去只会报找不到命令。团队插件的命令照样交给项目里的那份
- `self-update`、`changelog`（和别名 `up`）不交：它们管的是全局安装本身
- 交是在同一个进程里，不多起一个 Node，几乎不多花时间
- 想用全局的那份，设 `RULEO_USE_GLOBAL=1`：`RULEO_USE_GLOBAL=1 ruleo check`
- 加 `--debug` 时第一行写明用的是哪一份、什么版本，没交的话写明为什么

### 不安装，临时运行 {#temporary}

```sh
pnpm dlx @ruleo/cli create my-app    # 等同 pnpm create @ruleo my-app
```

只跑一次的事可以这样用。临时运行的没有新版本提示，要用新版本就在命令里写上版本号。

### 发布之前怎么用 {#before-publish}

`W` 指向 ruleo 仓库的检出，并且先在那里运行过 `pnpm install`：

```sh
W=<ruleo 仓库的路径>
node $W/packages/cli/src/bin.ts --help
```

在任何目录都可以这样运行，效果和全局安装的 `ruleo` 一样（`self-update` 除外：它会让你用 `git pull` 更新）。要试用生成的项目里的全套共享包，见 [共享包发布之前怎么试用](/guide/create/#before-publish)。

## 卸载 {#uninstall}

分三步。只用过 `check`、`info`、`run` 这些不留东西的命令的话，直接做第 2 步。

**1. 撤回 ruleo 写进别处的东西。** 用过 `ruleo ai` 的，先让它把写进各个 AI 工具的内容撤回来：包卸载以后就没有命令能做这件事了。

```sh
pnpm ruleo ai uninstall
```

- 撤回的是 ruleo 写过的规则、skill、MCP 条目和 hook（包括自动同步），以及 `~/.ruleo/ai/` 下这个范围的数据；你自己改过的文件留下，加 `--force` 才删
- 不写 `--scope` 时处理接入过的全部范围：当前项目，和写进家目录的（`--scope user`）。别的项目要到那个项目里再运行一次
- 在终端里会列出工具让你勾选，默认全选；加 `--dry-run` 先看会改什么

**2. 卸载包。** 怎么装的就怎么卸：

```sh
pnpm remove @ruleo/cli       # 装在项目里的；monorepo 的根目录加 -w
pnpm remove -g @ruleo/cli    # 全局安装的
```

别的包管理器全局安装的，用它自己的卸载命令，如 `npm uninstall --global @ruleo/cli`。

**3. 清掉留下的文件。**

| 位置                       | 是什么                                                                    | 怎么处理                                     |
| -------------------------- | ------------------------------------------------------------------------- | -------------------------------------------- |
| `~/.ruleo/`                | 新版本检查的记录（`update/`），`ruleo ai` 的数据（`ai/`）                 | 第 1 步做完以后整个删掉：`rm -rf ~/.ruleo`   |
| 项目里的 `ruleo.config.ts` | ruleo 的配置和注册的插件                                                  | 不再用 ruleo 就删掉，连同插件的目录          |
| `package.json` 的脚本      | 写了 `ruleo <命令>` 的脚本                                                | 删掉或换成原来的命令，否则会报找不到 `ruleo` |
| `ruleo.config.ts`          | [创建项目时写上的模板来源](/reference/create#provenance) 和你自己加的配置 | 引用了 `@ruleo/cli`，卸载后删掉它            |

ruleo 不改 shell 的配置，也不在项目里留缓存。它打开了 Node 的编译缓存，缓存放在系统的临时目录里（`node-compile-cache/`），由系统清理。

## 更新 {#update}

有新版本时，命令的结果后面会多一段提示，一天最多一次：

```
   ╭───────────────────────────────────╮
   │                                   │
   │   ruleo 有新版本！1.2.0 → 1.3.0   │
   │   更新请运行：ruleo self-update   │
   │                                   │
   ╰───────────────────────────────────╯
```

提示里的命令随安装方式变，照着运行就行：

| ruleo 是怎么装的                         | 怎么更新                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| pnpm 全局安装                            | `ruleo self-update`                                                                              |
| npm、yarn、bun、Volta、Homebrew 全局安装 | 提示里给出的那个包管理器自己的命令，如 `npm install --global @ruleo/cli@1.3.0`                   |
| 装在项目里                               | 提示里给出的 `pnpm update` 命令：它会改 `package.json` 和 lockfile，和其他依赖升级一样提交、评审 |
| `pnpm dlx` 这类临时运行                  | 不会提示；下次运行时写上新版本号                                                                 |

`ruleo self-update` 更新完会显示从旧版本到新版本之间的更新日志：

```
ruleo 已更新：1.2.0 → 1.3.0

1.3.0
  - 新增 ruleo self-update

1.2.1
  - check --changed 不再漏掉未跟踪的文件
```

- 自己运行 `pnpm add -g @ruleo/cli` 更新也可以，日志会在下一条 ruleo 命令后面显示；别的包管理器更新的也一样
- 只想看有没有新版本：`ruleo self-update --check`
- 以后想再看日志：`ruleo changelog`，或 `ruleo changelog --since 1.2.0`
- 项目的模板有更新时也会这样提示，见 [参考：模板更新的提示](./reference#template-notice)
- agent 和 CI 里不会出现这些提示。不想看到它们，设环境变量 `NO_UPDATE_NOTIFIER=1`

ruleo 按安装路径认是谁装的，怎么认见 [参考：self-update](./reference#self-update)；什么时候检查、记在哪里见 [参考：新版本的提示](./reference#update-notice)。

::: info 为什么不是一发版就提示
检查放在后台，结果下一次运行才用得上。ruleo 的命令大多几十毫秒就结束，等网络的话，每天总有一条命令会突然慢一秒。见 [决策](/design/decisions/ruleo-cli#revision-update)。
:::

::: warning 发版流程还没定
现在发布的包里还没有更新日志，更新以后只会显示版本号。见 [TODO：发版流程收进 CLI](/todo#release)。
:::

## 私有源和仓库要连 VPN 时 {#vpn}

ruleo 自己不发网络请求，要联网的都交给 pnpm 和 git，代理按它们自己的配置（`.npmrc`、git 的 `http.proxy`）。会联网的只有这几处：

| 什么时候                                                            | 连哪里                                           | 用什么     |
| ------------------------------------------------------------------- | ------------------------------------------------ | ---------- |
| 安装、`self-update`、后台查新版本                                   | `.npmrc` 里的源（`registry`、`@ruleo:registry`） | pnpm / npm |
| `ai init`、`pull`、`pin`、`unpin`、`push`，以及会话开始时的自动同步 | 团队仓库（`ruleo ai status` 的「团队仓库」一行） | git        |
| `create`、`generate`、`upgrade-template`、后台查模板的更新          | 模板仓库（`--source` 或 `generate.source`）      | git        |

私有源、公司的 GitLab 只能在 VPN 里访问时，没连 VPN 就连不上：域名解析不了，或者一直等到超时。ruleo 认出是连不上时，报错的第一行会这样说（git 的原文接在后面）：

```
检查网络，需要连 VPN 才能访问的先连上，再重试：连不上 gitlab.corp.example。
git clone https://gitlab.corp.example/team/ai.git 失败了（fatal: unable to access 'https://gitlab.corp.example/team/ai.git/': Could not resolve host: gitlab.corp.example）。
```

鉴权失败、地址写错这些不是网络的问题，报错照旧让你检查地址和权限。没连上时各处的表现：

- `self-update`：显示「向包的源查询 ruleo 的最新版本」，最多等 30 秒，然后报错
- 后台查新版本：什么都不说，第二天再查，不拖慢正在运行的命令
- `ai pull` 和自动同步：用上次拉下来的版本照常同步，多一条警告；`ai init`、`pin`、`push` 报错，什么都不改
- `create`、`generate`：报错，一个文件都不写

VPN 设了分流（只让名单里的地址走 VPN）时，把上表里用到的域名放进名单：私有源的域名（`pnpm config get registry`、`pnpm config get @ruleo:registry` 看是哪个），团队仓库和模板仓库所在的域名（通常是公司的 GitLab）。名单按 IP 段写的，要包括这些域名解析出来的地址；这些域名只有公司的 DNS 解析得了时，DNS 查询也要走 VPN。git 用 SSH 地址（`git@host:…`）时，连的是 SSH 端口，名单限制端口的话也要放行。

## 命令补全 {#completion}

全局安装以后，装一次补全，敲 `ruleo` 再按 Tab 就能补命令、子命令和参数：

```sh
ruleo completion
```

按 `SHELL` 环境变量认是 zsh、bash 还是 fish，认不出时加 `--shell zsh`。zsh 和 bash 的脚本写进 `~/.ruleorc`，再在 `~/.zshrc`（bash 是 `~/.bashrc`，macOS 上是 `~/.bash_profile`）末尾加一行引用它；新开一个终端生效。fish 写进它自己的补全目录，不改配置。各写到哪见 [参考](./reference#completion)。

候选是按 Tab 时现查的：在哪个项目里补，就补得出那个项目 `ruleo.config.ts` 里插件的命令；升级 ruleo 以后也不用重装。

::: tip 只装在项目里时
补全只对直接敲的 `ruleo` 生效，`pnpm ruleo` 补不了（Tab 交给的是 pnpm 自己的补全）。简称 `ru` 在 zsh、bash 里也能补，fish 里只补 `ruleo`。PATH 里没有 `ruleo` 时，`ruleo completion` 照样装好，另外提醒一句。
:::

::: warning 按 Tab 也会加载项目配置
候选是现查的，所以按 Tab 和运行一条 ruleo 命令一样，会加载当前目录的 `ruleo.config.ts` 和它引入的插件。在不信任的仓库里，按 Tab 也会执行它的代码。
:::

卸载：删掉 `~/.ruleorc` 和启动文件里引用它的两行；fish 删掉 `~/.config/fish/completions/ruleo.fish`。

## 下一步 {#next}

- 每个命令怎么用：[使用](./usage)
- 给团队加命令和检查：[写一个插件](./plugins)
