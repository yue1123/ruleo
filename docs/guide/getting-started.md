# 快速开始

这一页带你用 `create-ruleo` 创建一个项目，跑通开发、检查和提交。类型检查、lint、样式检查、依赖检查、测试和 Git hooks 在生成的项目里都已经配好，不用自己写配置。

::: tip 已经有项目了？
见 [接入已有项目](./existing-project)。
:::

## 准备 {#requirements}

| 工具 | 版本                             | 说明                                             |
| ---- | -------------------------------- | ------------------------------------------------ |
| Node | 22.22.2+、24.15+ 或 26+，推荐 24 | 项目根目录的 `.nvmrc` 写的是 `24`；不支持 23、25 |
| pnpm | 由 `packageManager` 字段指定     | 用 Corepack 自动切换；没有适配其他包管理器       |
| Git  | —                                | Git hooks 要装在 git 仓库里                      |

推荐用 [fnm](https://github.com/Schniz/fnm) 管 Node，Corepack 管 pnpm：

```sh
fnm install 24
fnm default 24
corepack enable
```

- fnm 的 shell 初始化要带上 `--use-on-cd`（如 zsh 里写 `eval "$(fnm env --use-on-cd --corepack-enabled)"`），进入项目目录时就按 `.nvmrc` 自动切换 Node。用 nvm 也能读这个文件，进目录自动切换要另外配 nvm 文档里的 shell hook，或者手动 `nvm use`
- `corepack enable` 之后，`pnpm` 命令按项目 `package.json` 的 `packageManager` 运行对应版本，第一次用时自动下载。fnm 下每个 Node 版本各自需要启用一次，`--corepack-enabled` 让 fnm 在装新版本时自动做这一步
- Node 25 起不再自带 Corepack，用 Node 26 的话先 `npm install -g corepack`

Node 版本不对时，`pnpm install` 直接失败，按最后两行换版本。`.nvmrc` 只写了大版本 `24`，fnm 会选本机已经装了的最新 24.x，不会自动下载更新的；`Got:` 是低于 24.15 的 24.x 时，运行 `fnm install 24` 装上最新的 24：

```
 ERR_PNPM_UNSUPPORTED_ENGINE  Unsupported environment (bad pnpm and/or Node.js version)

Your Node version is incompatible with "/Users/me/my-app".

Expected version: ^22.22.2 || ^24.15.0 || >=26
Got: v24.8.0
```

::: info 版本范围从哪来，为什么装不上就直接失败
范围来自依赖：stylelint、jsdom 等工具要求 22 至少是 22.22.2、24 至少是 24.15；vitest、stylelint、dependency-cruiser 都跳过了奇数版本 23、25。项目的 `engines.node` 照抄这个交集 `^22.22.2 || ^24.15.0 || >=26`。

pnpm 默认只对版本不符打一条警告、照样安装，结果是装好之后某个工具在运行时才报错，很难联系到 Node 版本上。项目的 `pnpm-workspace.yaml` 开了 `engineStrict`，Node 不满足项目或任何一个依赖的 `engines` 时，安装就停下来。
:::

## 1. 创建项目 {#create}

::: warning 共享包还没有发布
`@ruleo/*`（包括 `@ruleo/create` 和 `@ruleo/cli`）还没有发布到包注册表，下面的命令现在用不了。想在本机完整试一遍，见 [共享包发布之前怎么试用](./create/#before-publish)。
:::

```sh
pnpm create @ruleo my-app --template vue-app
```

```
✓ create（create）

  已创建 my-app：模板 vue-app，46 个文件
  模板来源  https://github.com/yue1123/ruleo-templates.git#main

  接下来
    cd my-app
    pnpm install
    pnpm dev
    pnpm build
    pnpm verify
```

- `my-app` 是项目目录，也是 `package.json` 里的 `name`
- `--template` 是模板名。现在只有 `vue-app`（Vite + Vue Router + Pinia + TanStack Query + vue-i18n）
- 模板放在独立的仓库 [ruleo-templates](https://github.com/yue1123/ruleo-templates) 里，每次运行时现拉。团队有自己的模板时，用 `--source` 写它的地址
- 装了 ruleo 的话，`pnpm ruleo create` 是同一条命令

更多用法（指定模板版本、私有仓库的权限、报错怎么办）见 [创建项目](./create/)。

## 2. 安装并启动 {#run}

```sh
cd my-app
pnpm install
pnpm dev
```

`pnpm install` 会顺便装上 Git hooks。安装时 pnpm 提示忽略了 lefthook 的构建脚本（`Ignored build scripts`）是正常的，hooks 由项目自己的 `prepare` 脚本安装。

`pnpm dev` 打开的是一个起始页，开始写自己的页面时把它换掉，见 [起始页](./project#welcome-page)。

## 3. 跑一遍完整检查 {#verify}

```sh
pnpm verify
```

它依次跑八项检查，有一项失败就停下：

| 检查       | 脚本              | 规则来自                             |
| ---------- | ----------------- | ------------------------------------ |
| 类型检查   | `pnpm typecheck`  | [TypeScript 配置](./typescript)      |
| lint       | `pnpm lint`       | [ESLint](./eslint/)                  |
| 样式检查   | `pnpm lint:style` | [Stylelint](./stylelint/)            |
| 依赖检查   | `pnpm depcheck`   | [依赖检查](./depcheck/)              |
| 未使用代码 | `pnpm knip`       | [Knip](./project#knip)               |
| 界面文案   | `pnpm i18n`       | [x18n](./project#i18n)               |
| 测试       | `pnpm test`       | [Vite](./vite/) 里的 Vitest 默认配置 |
| 打开页面   | `pnpm test:e2e`   | [用真实浏览器检查](./project#e2e)    |

最后一项要用到 Chrome，没装时先跑 `pnpm exec playwright install chrome`。刚生成的项目应该全部通过。以后每次改完代码都跑一次。

## 4. 做第一次提交 {#commit}

`create-ruleo` 已经执行过 `git init`，直接提交：

```sh
git add -A
git commit -m 'init'
```

提交被拦下了：

```
提交信息第一行不符合 Conventional Commits：init
可用的 type：feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert

exit status 1
🥊 conventional-commits: 提交信息第一行需符合 Conventional Commits，例如：feat(web): 新增用户列表页
```

这是 [Git hooks](./git-hooks/) 在工作。最后一行写明了下一步怎么做，按它改提交信息：

```sh
git commit -m 'chore: 初始化项目'
```

这次提交成功。检查全部通过时，hooks 不输出任何内容。

::: details 第一次提交时多出来的一段输出
仓库里还没有任何提交时，lefthook 会先打印这样一段：

```
│  > git show --no-patch --format="%P"
│    致命错误：您的当前分支 'main' 尚无任何提交
```

它不影响提交，从第二次提交起就没有了。
:::

## 下一步 {#next}

- [认识生成的项目](./project)：每个配置文件是什么、业务代码放在哪
- [日常开发流程](./workflow)：写代码、提交、跑检查时分别会发生什么
