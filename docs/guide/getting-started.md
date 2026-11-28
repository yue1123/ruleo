# 快速开始

这一页带你用 `create-ruleo` 创建一个项目，跑通开发、检查和提交。类型检查、lint、样式检查、依赖检查、测试和 Git hooks 在生成的项目里都已经配好，不用自己写配置。

::: tip 已经有项目了？
见 [接入已有项目](./existing-project)。
:::

## 准备 {#requirements}

| 工具 | 版本    | 说明                                               |
| ---- | ------- | -------------------------------------------------- |
| Node | ≥ 22.18 | 配置文件是 TypeScript，Node 从这个版本起能直接加载 |
| pnpm | —       | 文档按 pnpm 编写，没有适配其他包管理器             |
| Git  | —       | Git hooks 要装在 git 仓库里                        |

## 1. 创建项目 {#create}

::: warning 共享包还没有发布
`@ruleo/*` 和 `@ruleo/create` 还没有发布到包注册表，下面的命令现在用不了。想在本机完整试一遍，见 [共享包发布之前怎么试用](./create/#before-publish)。
:::

```sh
pnpm create @ruleo my-app --template vue-app --source <模板仓库地址>
```

```
已创建 my-app：模板 vue-app，21 个文件
模板来源：<模板仓库地址>#main

接下来：
  cd my-app
  pnpm install
  pnpm dev
  pnpm build
  pnpm verify
```

- `my-app` 是项目目录，也是 `package.json` 里的 `name`
- `--template` 是模板名。现在只有 `vue-app`（Vite + Vue Router + Pinia + TanStack Query）
- `--source` 是模板仓库的地址。模板放在一个独立的 git 仓库里，地址还没有定下来，现在每次都要写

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

它依次跑五项检查，有一项失败就停下：

| 检查     | 脚本              | 规则来自                             |
| -------- | ----------------- | ------------------------------------ |
| 类型检查 | `pnpm typecheck`  | [TypeScript 配置](./typescript)      |
| lint     | `pnpm lint`       | [ESLint](./eslint/)                  |
| 样式检查 | `pnpm lint:style` | [Stylelint](./stylelint/)            |
| 依赖检查 | `pnpm depcheck`   | [依赖检查](./depcheck/)              |
| 测试     | `pnpm test`       | [Vite](./vite/) 里的 Vitest 默认配置 |

刚生成的项目应该全部通过。以后每次改完代码都跑一次。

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
