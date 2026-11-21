# 创建项目

`create-ruleo`（`@ruleo/create`）用来创建新项目，作用和 create-vue、create-vite 一样。区别在于：生成的项目已经接好了本站介绍的全部规范，包括 TypeScript、ESLint + oxlint、Stylelint、依赖检查、Git hooks 和测试，不用再按 [快速开始](../getting-started) 一项项接入。

模板不在 CLI 里，而是放在一个独立的模板仓库里，CLI 运行时用 git 拉取。改了模板，合并到模板仓库的 `main` 分支就生效，CLI 不用发新版本。为什么这样设计，见 [架构决策：创建项目](/design/decisions/create)。

## 创建一个项目 {#usage}

```sh
pnpm create @ruleo my-app --template vue-app --source <模板仓库地址>
```

- `my-app` 是项目目录，目录名就是 `package.json` 的 `name`，所以只能用 npm 包名允许的字符（小写字母、数字和 `- . _ ~`）。目录必须不存在，或者是空目录
- `--template` 是模板名，现有的模板见 [模板一览](#templates)
- `--source` 是模板仓库的地址。模板仓库的地址还没有定下来，CLI 里没有默认值，现在每次都要写

在终端里运行时，没写目录或模板，CLI 会逐项询问。CI 和 AI agent 这类非交互环境里不会询问，必须写全，否则直接报错。全部参数见 [create-ruleo 参考](/reference/create)。

创建成功后的输出：

```
已创建 my-app：模板 vue-app，21 个文件
模板来源：../fe-templates（工作区，包括未提交的改动）

接下来：
  cd my-app
  pnpm install
  pnpm dev
  pnpm build
  pnpm verify
```

目标目录不在任何 git 仓库里时，CLI 会顺便执行 `git init`。`pnpm install` 时，`prepare` 脚本会装上 Git hooks，而 hooks 只能装在 git 仓库里。如果目标目录已经在某个 git 仓库里（比如在 monorepo 里新建一个包），CLI 不会再 `git init`，并在输出里说明。

### 私有仓库的访问权限 {#auth}

模板仓库用 `git fetch` 拉取，用的是本机已有的 git 凭据（SSH key、credential helper），不用给 CLI 另外配 token。能 `git clone` 模板仓库，就能用它创建项目。拉取失败时，先在终端里试一下：

```sh
git ls-remote <模板仓库地址>
```

### 指定模板的版本 {#ref}

默认拉取模板仓库的 `main` 分支。要用某个分支、tag 或 commit 时，加上 `--ref`：

```sh
pnpm create @ruleo my-app -t vue-app --source <模板仓库地址> --ref v1.2.0
```

## 模板一览 {#templates}

| 模板      | 生成什么                              |
| --------- | ------------------------------------- |
| `vue-app` | Vue 应用（Vite + Vue Router + Pinia） |

React 应用、工具库、组件库模板还在规划中，做好后会出现在这里。

## 生成的项目里有什么 {#what-you-get}

以 `vue-app` 为例：

| 文件                                       | 作用                                                               |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `tsconfig.json`、`tsconfig.node.json`      | 继承 [`@ruleo/ts-config`](../typescript) 的 `vue-app` / `node` 预设 |
| `eslint.config.ts`、`.oxlintrc.json`       | [ESLint + oxlint](../eslint/)，开启 Vue 规则                       |
| `stylelint.config.ts`                      | [Stylelint](../stylelint/)                                         |
| `.dependency-cruiser.ts`                   | [依赖检查](../depcheck/) 的 Vue 预设                               |
| `vite.config.ts`、`src/test-setup.ts`      | [Vite 约定](../vite/) 和测试默认值                                 |
| `lefthook.yml`                             | [Git hooks](../git-hooks/)                                         |
| `.prettierrc`、`.prettierignore`           | Prettier 格式化                                                    |
| `.vscode/`                                 | 推荐的编辑器扩展和保存时自动修复，见 [编辑器设置](../editor)       |
| `src/router/`、`src/views/WelcomeView.vue` | 路由和起始页                                                       |

常用脚本：

| 脚本            | 作用                                           |
| --------------- | ---------------------------------------------- |
| `pnpm dev`      | 启动开发服务器                                 |
| `pnpm build`    | 构建                                           |
| `pnpm verify`   | 依次跑类型检查、lint、样式检查、依赖检查和测试 |
| `pnpm lint:fix` | 自动修复 import 排序等可以自动修复的问题       |
| `pnpm format`   | 用 Prettier 格式化全部文件                     |

### 这些工具不能在创建时关掉 {#no-switches}

用哪些工具由模板决定，创建时没有「不要 ESLint」「不要 Stylelint」这类开关。不同类型的项目工具确实不同，比如工具库没有样式，就不会带 Stylelint，但这是模板决定的，不是创建时选的。

嫌某条规则太严时，在生成的配置文件里调整这一条规则，不要关掉整个工具：

| 工具      | 怎么调整                                      |
| --------- | --------------------------------------------- |
| ESLint    | [定制 ESLint 规则](../eslint/customize)       |
| Stylelint | [定制 Stylelint 规则](../stylelint/customize) |
| 依赖检查  | [定制依赖检查规则](../depcheck/customize)     |
| Git hooks | [配置与定制](../git-hooks/configuration)      |

这样改动会留在项目的配置文件里，review 时看得到，也知道为什么改。

### 起始页 {#welcome-page}

`pnpm dev` 打开的是一个起始页：一组叠放的平板图示（颜色从下到上是 pnpm、Vite、Vue 的主题色）、一个计数按钮，底部是团队文档和 GitLab 仓库两张卡片。

起始页的脚本、模板和样式都写在 `src/views/WelcomeView.vue` 一个文件里，旁边只有一个测试 `WelcomeView.test.ts`。开始写自己的页面时：

1. 删掉 `src/views/WelcomeView.vue` 和 `src/views/WelcomeView.test.ts`
2. 把 `src/router/index.ts` 里的路由改成指向你自己的页面

删掉测试后，如果项目里一个测试文件都没有，`pnpm test` 会因为找不到测试而失败，记得同时加上你自己页面的测试。

## 共享包发布之前怎么试用 {#before-publish}

`@ruleo/*` 共享包和 `@ruleo/create` 还没有发布到包注册表，现在 `pnpm create @ruleo` 用不了，生成的项目也装不上依赖。在那之前，可以这样在本机完整试一遍。

**1. 直接运行仓库里的 CLI**（`W` 是 ruleo 仓库的路径）：

```sh
node $W/packages/create/src/cli.ts my-app -t vue-app --source <模板仓库地址或本地目录>
```

**2. 把共享包打成 tarball：**

```sh
mkdir -p /tmp/fe-tgz && for n in eslint-config ts-config lefthook-config stylelint-config depcruise-config vite-config; do (cd $W/packages/$n && pnpm pack --pack-destination /tmp/fe-tgz); done
```

**3. 在生成项目的 `package.json` 里加上 `pnpm.overrides`，把依赖指到这些 tarball：**

```json
{
  "pnpm": {
    "overrides": {
      "@ruleo/eslint-config": "file:/tmp/fe-tgz/repo-eslint-config-0.0.0.tgz",
      "@ruleo/ts-config": "file:/tmp/fe-tgz/repo-ts-config-0.0.0.tgz",
      "@ruleo/lefthook-config": "file:/tmp/fe-tgz/repo-lefthook-config-0.0.0.tgz",
      "@ruleo/stylelint-config": "file:/tmp/fe-tgz/repo-stylelint-config-0.0.0.tgz",
      "@ruleo/depcruise-config": "file:/tmp/fe-tgz/repo-depcruise-config-0.0.0.tgz",
      "@ruleo/vite-config": "file:/tmp/fe-tgz/repo-vite-config-0.0.0.tgz"
    }
  }
}
```

**4. 安装并检查：**

```sh
pnpm install && pnpm verify && pnpm dev
```

不要用 `link:` 直接指向包目录：那样依赖会从 ruleo 仓库的 `node_modules` 里解析，和发布后的情况不一样。实测 Stylelint 检查 `.vue` 时会报找不到 `postcss-html`，tarball 安装则没有这个问题。

## 常见问题 {#faq}

### 报「不是空目录」 {#not-empty}

```
my-app 不是空目录，换一个目录名或先清空它。
```

CLI 不会往已有文件的目录里写文件，以免覆盖。换一个目录名，或者先把目录清空。

目标路径已经是一个文件时，报错是：

```
afile 已经存在，而且不是目录，换一个目录名。
```

这两项检查在拉取模板仓库之前就做，不用等拉取完才知道。项目名不合法也一样。

### 报「拉取模板仓库 … 失败」 {#fetch-failed}

```
拉取模板仓库 ../fe-templates 的 nope 失败，检查地址和 --ref 是否正确、本机能否访问这个仓库（如 git ls-remote ../fe-templates）。
致命错误：无法找到远程引用 nope
```

第一行之后是 git 自己的报错。常见原因：`--ref` 写的分支或 tag 不存在、地址写错、本机没有这个仓库的权限。先按提示运行 `git ls-remote`，能列出分支就说明地址和权限都没问题。

### 报「项目名 … 不能作为 npm 包名」 {#invalid-name}

```
项目名 My App 不能作为 npm 包名：目录名就是项目名，只能用小写字母、数字和 - . _ ~。
```

目录名会直接写进 `package.json` 的 `name`，所以要符合 npm 包名的规则。把目录名改成小写、用 `-` 连接，比如 `my-app`。

### 报「升级 @ruleo/create 后再运行」 {#upgrade}

```
模板仓库的 templates.json 是第 2 版格式，这个 CLI 只认识第 1 版，升级 @ruleo/create 后再运行。
```

模板仓库改了清单格式，本机的 CLI 版本太旧。升级 `@ruleo/create` 即可；用 `pnpm create @ruleo` 时，pnpm 每次都会取最新版本。

### 第一次提交被 risky-paths 拦下 {#first-commit}

在刚生成的项目里第一次提交时，Git hooks 的 `risky-paths` 规则会把 `lefthook.yml`、`.prettierignore` 当成「修改关键配置」。这是目前的已知问题，修复后首次提交会直接放行。

在那之前：人提交时只会打印一段提示，不影响提交；让 AI agent 提交时会被拦下，由人运行下面的命令确认后再让它提交，见 [与 AI agent 协作](../git-hooks/ai-agents#risky-paths)。

```sh
sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh approve
```

## 维护模板 {#maintain}

要新增模板、修改模板里的文件，见 [维护模板仓库](./templates)。
