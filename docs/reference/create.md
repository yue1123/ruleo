# 创建项目：create-ruleo 和 ruleo create

`pnpm create @ruleo` 和 `pnpm ruleo create` 是同一条命令：`@ruleo/create` 只把参数原样转给 `@ruleo/cli` 的 `create`，提问、报错、输出和退出码都一样。怎么用见 [快速开始](/guide/getting-started) 和 [创建项目](/guide/create/)，生成的项目里有什么见 [认识生成的项目](/guide/project)；模板仓库怎么组织，见 [维护模板仓库](/guide/create/templates)。

## 命令行 {#cli}

```sh
pnpm create @ruleo [目录] [--template <模板>] [--source <地址>] [--ref <ref>]
pnpm ruleo create [目录] [--template <模板>] [--source <地址>] [--ref <ref>]
```

| 参数             | 说明                                                            | 默认值                                                       |
| ---------------- | --------------------------------------------------------------- | ------------------------------------------------------------ |
| `目录`           | 项目目录，目录名写进 `package.json` 的 `name`。必须不存在或为空 | 终端里询问；没有终端时必填                                   |
| `-t, --template` | 模板名，取模板仓库 `templates.json` 里的键                      | 终端里列出供选择；没有终端时必填                             |
| `--source`       | 模板仓库：git 地址，或本地目录、git bundle 文件（相对当前目录） | `ruleo.config.ts` 的 `generate.source`，其次是默认的模板仓库 |
| `--ref`          | 分支、tag 或 commit（完整的 40 位 SHA）                         | 没写 `--source` 时用 `generate.ref`，否则 `main`             |

还有 ruleo 每个命令都有的 `--help`、`--json`、`--debug`。`create` 不依赖项目配置：当前目录往上找到的 `ruleo.config.ts` 读不了时（比如还没 `pnpm install` 的仓库），只在 stderr 警告一句，照常创建，这时也用不到它的 `generate.source`。`--patch` 会报错：创建项目要新建整个目录和 git 仓库，没有补丁可给。

`--help` 的输出：

```
用法：pnpm ruleo create [<directory>] [--template <值>] [--source <值>] [--ref <值>] [--json] [--patch] [--debug]

从模板仓库创建项目，lint、检查、hooks、测试都已配好（create）

位置参数：
  <directory>         项目目录，目录名就是 package.json 的 name；不写时在终端里询问

参数：
  -t, --template <值>  模板名；不写时列出模板仓库里的模板供选择
  --source <值>       模板仓库：git 地址，或本地目录（调试模板用，不写 --ref 时直接读工作区）；不写时用 ruleo.config.ts 的 generate.source，再其次是默认的模板仓库
  --ref <值>          模板仓库的分支、tag 或 commit，默认 main
```

用 `pnpm create @ruleo --help` 看到的是同一份，用法一行也写的是 `pnpm ruleo create`。

### 从哪个模板仓库拉 {#source}

按顺序取第一个有的：

1. `--source`（和 `--ref`）
2. 往上找到的 `ruleo.config.ts` 里的 `generate.source`（和 `generate.ref`；只写了 `ref` 时它配的是默认的模板仓库，和 `ruleo generate` 一样），本地目录相对 `ruleo.config.ts` 所在的目录。和 [`ruleo generate`](/cli/reference#generate-config) 用的是同一个模板仓库
3. 默认的模板仓库 `https://github.com/yue1123/ruleo-templates.git`

`--source` 和 `--ref` 怎么决定读什么：

| `--source` | 写了 `--ref`            | 没写 `--ref`                   |
| ---------- | ----------------------- | ------------------------------ |
| git 地址   | 拉取这个 ref            | 拉取 `main`                    |
| 本地目录   | 按 git 提交拉取这个 ref | 直接读工作区，包括未提交的改动 |

读本地目录的工作区时，目录在 git 仓库里（包括是某个仓库的子目录）就跳过 `.gitignore` 忽略的文件（用 `git ls-files -co --exclude-standard` 列出），`.env.local`、`dist/`、`coverage/` 这类文件不会被复制，结果和按提交拉取一致，只多了没提交的改动；目录不在 git 仓库里时复制所有文件。

拉取用的是 `git init` + `git fetch --depth 1 <地址> <ref>`，而不是 `git clone --branch`，所以 ref 可以是 commit，但要写完整的 SHA。拉到的文件放在系统临时目录里，生成完就删除。

### 输出 {#output}

```
✓ create（create）

  已创建 my-app：模板 vue-app，68 个文件
  模板来源  /Users/me/ruleo-templates（工作区，包括未提交的改动，不含 .gitignore 忽略的文件）

  接下来
    cd my-app
    pnpm install
    pnpm dev
    pnpm build
    pnpm verify
```

在终端里回答过目录或模板的，最后多一行和这次回答等价的参数，下次加上就不用再回答（写进脚本、交给 agent 时用）：

```
  下次不用回答问题，加上参数  my-app --template vue-app --source /Users/me/ruleo-templates
```

只给参数、不带命令名：`pnpm create @ruleo` 和 `pnpm ruleo create` 运行的是同一份代码，分不出是哪一种，两种写法后面接的参数一样。`--source`、`--ref` 只在这次写了时带上；带空格这类字符的加引号，以 `-` 开头的目录写成 `./-app`，免得被当成参数（「接下来」里的 `cd` 也一样）。`--json` 时没有这一行。

目标目录已经在一个 git 仓库里时多一行「目标目录已经在一个 git 仓库里，没有执行 git init」。目标目录在一个 pnpm 工作区里时，stderr 上先提醒一句（状态是 `⚠`，照样生成）：生成的是一个独立的仓库，往已有的仓库里加包应该用 `ruleo generate`。

`--json` 时 `items[0].data` 是：

| 字段             | 说明                                                |
| ---------------- | --------------------------------------------------- |
| `project`        | 写进 `package.json` 的 `name`                       |
| `directory`      | 项目目录的绝对路径                                  |
| `template`       | 模板名                                              |
| `source`         | 模板仓库和版本，给人看的                            |
| `files`          | 写入的文件，相对项目目录，排好序                    |
| `gitInitialized` | 有没有执行 `git init`                               |
| `next`           | 接下来要运行的命令，按顺序（`cd`、`pnpm install`…） |

### 退出码 {#exit-codes}

| 退出码 | 含义                                                  |
| ------ | ----------------------------------------------------- |
| `0`    | 创建成功                                              |
| `2`    | 参数、模板仓库或目标目录有问题，见报错和 `error.code` |
| `130`  | 在询问时按了 Esc 或 Ctrl+C 取消                       |

## 记下的模板来源 {#provenance}

生成的项目在根目录的 `ruleo.config.ts` 里写着自己是从哪个模板、哪一份模板仓库来的：

```ts
import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  // 项目来自哪个模板：ruleo generate 从这里拉生成器，ruleo upgrade-template 升级后更新它
  template: {
    name: 'vue-app',
    source: 'git@git.example.com:web/templates.git',
    ref: 'main',
    commit: '4fd5cfa…',
  },
})
```

| 字段     | 什么时候有                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`   | 总有，模板名                                                                                                                                  |
| `source` | 模板仓库的地址。从本机的目录创建时是绝对路径，只在这台机器上有效，上面多一行注释提醒换成 git 地址；地址里带着密码时不写，免得把密码提交进项目 |
| `ref`    | 和 `source` 一起出现，就是拉取时用的 ref；直接读本地目录的工作区时没有                                                                        |
| `commit` | 按 git 拉取时（包括本地目录写了 `--ref`），拉到的那个提交；读工作区时没有                                                                     |

- `ruleo generate` 没写 `--source`、也没配 `generate.source` 时，从这里的 `source` 和 `ref` 拉生成器
- `ruleo upgrade-template` 从 `commit` 合并到新的模板，合并后更新 `ref` 和 `commit`

模板仓库换了地址，直接改 `source`。模板自己带了 `ruleo.config.ts` 时，这一段加在它的最前面，其余保留；项目没装 `@ruleo/cli`（只用全局的 ruleo）时，文件写成普通的 `export default { … }`。

::: info 为什么写在 ruleo.config.ts 里
原来写在 `package.json` 的 `ruleo.template`，在那里看不出它是干什么的。放进 ruleo 自己的配置文件，旁边写得下注释，地址变了也知道去哪改；项目以后要加脚本说明、插件，文件也已经在了。
:::

## 升级模板 {#upgrade}

```
用法：pnpm ruleo upgrade-template [--check] [--conflicts] [--source <值>] [--ref <值>] [--from <值>] [--json] [--patch] [--debug]
```

| 参数          | 说明                                                                | 不写时                                                           |
| ------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `--check`     | 只查模板有没有更新，不改文件，见 [下面](#check)                     | 升级                                                             |
| `--conflicts` | 列出上次升级还没处理完的冲突，不改文件，见 [处理冲突](#conflicts)   | 升级                                                             |
| `--source`    | 模板仓库的 git 地址或本地目录。只是这一次换个地方拉，不改记下的地址 | `ruleo.config.ts` 的 `generate.source`，其次是 `template.source` |
| `--ref`       | 升级到哪个分支、tag 或 commit。本地目录也按提交拉取，不读工作区     | 和用到的地址写在一起的 ref，其次 `main`                          |
| `--from`      | 项目现在对应模板仓库的哪个 commit                                   | 记下的 `commit`                                                  |
| `--patch`     | 不改文件，输出 git diff，在项目根目录 `git apply` 能直接应用        | 直接改文件，要求工作区没有还没提交的改动                         |

只看模板在两个版本之间改过的文件，按项目里的样子决定怎么办：

| 模板的改动 | 项目里的文件 | 结果                                                                                                                                                  |
| ---------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 改了       | 没动过       | 换成模板的                                                                                                                                            |
| 改了       | 改过         | `git merge-file` 合并；同一处冲突时写上标记，见 [处理冲突](#conflicts)。工具生成的文件（开头有 `Generated by`、「不要手改」）留着项目的，重新生成一次 |
| 改了       | 删掉了       | 不加回来                                                                                                                                              |
| 新增       | 没有         | 新增                                                                                                                                                  |
| 新增       | 有，内容不同 | 留着项目的，报出来                                                                                                                                    |
| 删掉       | 没动过       | 删掉                                                                                                                                                  |
| 删掉       | 改过         | 留着，报出来                                                                                                                                          |

- `package.json` 逐个键合并，数组整个比较；冲突时留着项目的值，报出是哪个键、模板改成了什么
- 二进制文件、不是 UTF-8 的文本两边都改过时，留着项目的
- 路径上有符号链接时不写，免得写到项目外面
- 有冲突时能合并的照样合并，退出码是 `1`
- 模板标明是 [起始代码](#starters) 的，项目动过以后就不参与合并

`--json` 的 `data` 是 `{ template, from, to, files: [{ path, action, conflicts: [{ key?, reason }] }] }`：`from`、`to` 是模板仓库的提交，`action` 是 `create`、`update`、`delete`、`keep`（没有动它，只有冲突要处理）之一。已经是最新时 `files` 是空的。另外有 `held`（模板改了、因为项目动过起始代码而没有更新的文件）和 `compareUrl`（对比两个版本的网页，认不出平台时没有）。

### 处理冲突 {#conflicts}

有冲突的文件登记成 git 的合并冲突，和 `git merge` 冲突时一样：

- `git status` 里是 `UU`、`UD`、`AA`，编辑器显示成合并冲突，`git commit` 会拒绝
- `git checkout --ours <文件>` 选项目的，`--theirs` 选模板的，或者手动合并；处理好一个就 `git add` 一个
- 用了 `git commit -a` 或 `git add -A`，git 就当成处理好了：还带着标记的由 [`conflict-markers`](/reference/git-hooks/rules#conflict-markers) 拦下。`package.json` 冲突时留着项目的值、没有标记，这样提交拦不住
- 都处理完之前不能再升级

`ruleo upgrade-template --conflicts` 列出还没处理完的，每处给出原来的模板、新的模板和项目各是什么，以及怎么处理。它只读 git 里登记的内容，不用联网，隔天、换一个 AI 工具都能接着用。还有没处理完的时退出码是 `1`，`--json` 的 `data` 是 `{ files: [{ path, kind, excerpt?, keys? }] }`，`kind` 是：

| `kind`         | 是什么                          | 文件现在的内容                            |
| -------------- | ------------------------------- | ----------------------------------------- |
| `text`         | 两边改了同一处                  | 写着冲突标记，`excerpt` 是带标记的片段    |
| `package.json` | 两边改了同一个键                | 留着项目的值，`keys` 是冲突的键和两边的值 |
| `added`        | 两边各新建了一个，内容不同      | 项目的，`excerpt` 是模板的                |
| `deleted`      | 模板删掉了，项目里改过          | 项目的。不用了就 `git rm`                 |
| `generated`    | 工具生成的文件，两边对不上      | 项目的，重新生成一次                      |
| `binary`       | 二进制文件，或不是 UTF-8 的文本 | 项目的                                    |

在终端里运行升级、有冲突时，会给出一句能直接发给 AI 的话，并问要不要复制到剪贴板。由 agent 运行时直接给出 `--conflicts` 的内容。

不想升级了：`git reset --hard`，再照输出里的 `git clean` 删掉新增的文件。升级之前要求工作区干净，所以不会丢掉别的改动。

### 起始代码 {#starters}

起始页、入口文件这些生成以后就归项目，模板再改也不该动你的业务代码。模板仓库在 [`templates.json`](#manifest) 的 `starters` 里写明是哪些：

- 项目一个都没动过时，照常更新
- 动过（或删掉）其中一个，**整组都不更新**，也不算冲突，只列出模板改了哪几个、去哪看。按整组算是因为它们互相引用，只更新一部分会对不上

清单按新的模板算，创建项目时模板还没写 `starters` 的也管用。

### 有没有更新 {#check}

`ruleo upgrade-template --check` 去问模板仓库现在在哪个提交（`git ls-remote`，不下载内容），和项目记下的比：

```
✓ upgrade-template（create）
  模板有更新：68fcfdb → aa58f48
  改了什么：https://github.com/yue1123/ruleo-templates/compare/68fcfdb...aa58f48
  升级请运行：pnpm ruleo upgrade-template
```

- 版本是提交上的 tag，没有 tag 时是提交号的前 7 位
- 对比的链接按域名认平台：有 `github`、有 `gitlab`（自建的也认）、Gitee、Codeberg。认不出的不给链接，本机的目录也没有
- `ref` 写的是 tag 或提交时，就是固定在那里，不会有更新
- 比的是整个模板仓库的提交：只改了别的模板、生成器或 README 也算有更新，升级时会发现没有文件要改，只更新记下的提交
- 有没有更新退出码都是 `0`，查不到是 `2`。`--json` 的 `data` 是 `{ from: { commit, name }, to: { commit, name }, compareUrl? }`，两个 `commit` 一样就是最新

不用自己记着查：在终端里运行别的 ruleo 命令时，会 [自动检查并提示](/cli/reference#template-notice)。

## templates.json {#manifest}

模板仓库根目录的清单文件。

```json
{
  "schemaVersion": 1,
  "templates": {
    "vue-app": {
      "description": "Vue 应用（Vite + Vue Router + Pinia + TanStack Query）",
      "layers": ["base", "eslint", "stylelint", "tailwind", "depcheck", "knip", "vitest", "msw"]
    }
  }
}
```

| 字段                           | 说明                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`                | 清单格式的版本，现在必须是 `1`。比 ruleo 认识的版本新时报错，提示升级 ruleo                                       |
| `templates`                    | 模板表，键是模板名，至少要有一个模板                                                                              |
| `templates.<模板>.description` | 一句说明，选择模板和报错时显示给使用者，不能为空                                                                  |
| `templates.<模板>.layers`      | 按顺序叠加的层名，对应 `layers/<层>/` 目录；不能重复，可以是空数组                                                |
| `templates.<模板>.starters`    | 可以不写。[起始代码](#starters) 的文件和目录，路径相对生成的项目，如 `["src/main.ts", "src/pages"]`；不支持通配符 |

模板名和层名都是目录名，只能用小写字母、数字和 `-`。每个模板必须有对应的 `templates/<模板>/` 目录，每个层必须有对应的 `layers/<层>/` 目录。多余的字段会报错，避免写错字段名却没有发现。

组合规则见 [维护模板仓库：生成项目时怎么组合](/guide/create/templates#compose)。

## 报错 {#errors}

报错的第一行都是一句完整的说明，写明怎么改；`--json` 时 `error.code` 是下面的 code。参数写错（不认识的参数、`--ref` 后面没有值、位置参数多了）由 ruleo 统一报，code 见 [ruleo 的报错](/cli/reference#errors)。

| code                        | 报错（开头）                                                                      | 原因和改法                                                                                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CREATE_NO_SOURCE`          | `加上 --source <模板仓库的 git 地址或本地目录>`                                   | `upgrade-template`：`ruleo.config.ts` 的 `template` 里没有 `source`（创建时地址里带着密码就不会写），也没有配置 `generate.source`。这时不用默认的模板仓库，免得拉错 |
| `CREATE_DIRECTORY_REQUIRED` | `写上项目目录`                                                                    | 没有终端（CI、agent、管道）时必须写目录                                                                                                                             |
| `CREATE_TEMPLATE_REQUIRED`  | `加上 --template <模板>`                                                          | 没有终端时必须写模板，报错里列出了可选的模板                                                                                                                        |
| `CREATE_UNKNOWN_TEMPLATE`   | `把 --template 换成下面其中一个`                                                  | 模板名写错，报错里列出了可选的模板                                                                                                                                  |
| `CREATE_EMPTY_OPTION`       | `给 --source 写上值，或去掉它`                                                    | 参数写了却是空的，多半是脚本里的变量没有值                                                                                                                          |
| `CREATE_PATCH_UNSUPPORTED`  | `去掉 --patch`                                                                    | 创建项目不能只输出补丁                                                                                                                                              |
| `CREATE_INVALID_NAME`       | `项目名 … 不能作为 npm 包名`                                                      | 目录名不符合 npm 包名规则，改成小写字母、数字和 `-`                                                                                                                 |
| `CREATE_TARGET_UNAVAILABLE` | `… 不是空目录`、`… 已经存在，而且不是目录`、`读不了 …`                            | 目标目录里已经有文件、目标路径是文件、没有读权限                                                                                                                    |
| `CREATE_GIT_MISSING`        | `没有找到 git`                                                                    | 本机没有安装 git；拉取之前、写入任何文件之前就会检查                                                                                                                |
| `CREATE_FETCH_FAILED`       | `检查模板仓库的本地目录写对了没有`、`拉取模板仓库 … 失败`、`列出 … 里的文件失败`  | 本地目录不存在、地址或 ref 写错、本机没有权限；用 git 拉取失败时后面附带 git 的原始报错                                                                             |
| `CREATE_MANIFEST_INVALID`   | `模板仓库根目录没有 templates.json`、`templates.json 的 …`、`升级 ruleo 后再运行` | `--source` 指向的不是模板仓库、清单写错、清单格式比 ruleo 新                                                                                                        |
| `CREATE_NO_PROVENANCE`      | `在 … 里写上 template`                                                            | `upgrade-template`：`ruleo.config.ts` 里没有 `template`，不知道项目来自哪个模板                                                                                     |
| `CREATE_NO_BASE`            | `加上 --from <创建项目时模板仓库的提交>`                                          | `upgrade-template`：没有记下创建时的提交                                                                                                                            |
| `CREATE_DIRTY`              | `先提交或挪走还没提交的改动再运行`、`先 git init 并提交一次再运行`                | `upgrade-template`：工作区不干净，或不在 git 仓库里                                                                                                                 |
| `CREATE_UNRESOLVED`         | `先处理完冲突再升级`、`按 git 的提示处理完再运行`                                 | `upgrade-template`：上次升级的冲突还没处理完；`--conflicts`：现在的冲突来自正在进行的 git merge、rebase                                                             |
| `CREATE_UPGRADE_FAILED`     | 看原文                                                                            | `upgrade-template`：合并或写入失败                                                                                                                                  |
| `CREATE_WRITE_FAILED`       | 见下                                                                              | 组合模板或写入时出错                                                                                                                                                |

连不上模板仓库（域名解析不了、超时等）时，`CREATE_FETCH_FAILED` 的第一行换成检查网络、需要 VPN 的先连上，并说出连不上的 host，原来的那句接在后面，见 [私有源和仓库要连 VPN 时](/cli/install#vpn)。

`CREATE_WRITE_FAILED` 的几种报错：

| 报错（开头）                           | 原因和改法                                                     |
| -------------------------------------- | -------------------------------------------------------------- |
| `写入 … 失败`                          | 目标目录没有写权限；检查权限后清空目录再运行                   |
| `… 里的 … 是符号链接`                  | 模板里有符号链接，不复制符号链接，换成普通文件                 |
| `… 的目录 … 是符号链接`                | 模板或层的目录是符号链接，可能指到模板仓库外面，换成真正的目录 |
| `… 在层 a 和层 b 里写了不同的值`       | 两个层的 `package.json` 给同一个键写了不同的值，只在其中一处写 |
| `… 同时出现在层 a 和模板 b 里`         | 同一个文件出现在两个地方，只保留一处                           |
| `…（层 a）和 …（模板 b）只差大小写`    | 两处的路径只差大小写，不区分大小写的文件系统上会互相覆盖，改名 |
| `… 在层 a 里是文件，在模板 b 里是目录` | 同一个路径一处是文件、一处是目录，生成时放不下，改名           |
| `文件已写好，但 git init 失败`         | 文件已经写入，在项目目录里手动运行 `git init`                  |
