# 创建项目

`create-ruleo` 的基础用法在 [快速开始](../getting-started)。这一页讲其余的：全部参数、模板从哪里来、目标目录的规则，以及报错怎么办。

```sh
pnpm create @ruleo [目录] [--template <模板>] [--source <模板仓库地址>] [--ref <版本>]
```

已经装了 ruleo 的话，`pnpm ruleo create` 是同一条命令，参数、提问、报错和输出都一样：`pnpm create @ruleo` 只是把参数转给它，给还没有项目、也没装 ruleo 的时候用。

::: warning 共享包还没有发布
`@ruleo/*`（包括 `@ruleo/create` 和 `@ruleo/cli`）还没有发布到包注册表，`pnpm create @ruleo` 现在用不了。在本机试用的办法见 [共享包发布之前怎么试用](#before-publish)。
:::

## 它做了什么 {#how}

```mermaid
flowchart LR
  check[检查目录名<br/>和目标目录] --> fetch[用 git 拉取<br/>模板仓库] --> compose[选模板<br/>组合出项目文件] --> write[写入目标目录<br/>写上模板来源] --> init[git init]
  class fetch ghHit
```

CLI 里没有模板，每次运行时现拉。目录名和目标目录在拉取之前就检查。

::: info 为什么模板放在独立的仓库里
模板改得比 CLI 勤：升级一个依赖、调一个配置文件。放在独立的仓库里，改完合并到 `main` 就生效，CLI 不用发新版本。详见 [架构决策：创建项目](/design/decisions/create)。
:::

## 参数 {#usage}

| 参数             | 说明                                | 不写时                                                              |
| ---------------- | ----------------------------------- | ------------------------------------------------------------------- |
| `目录`           | 项目目录，见 [目标目录](#target)    | 在终端里询问                                                        |
| `-t, --template` | 模板名，见 [模板一览](#templates)   | 在终端里列出模板供选择                                              |
| `--source`       | 模板仓库的 git 地址                 | 用 `ruleo.config.ts` 的 `generate.source`，也没有时用默认的模板仓库 |
| `--ref`          | 模板的版本，见 [模板从哪里来](#ref) | `main` 分支                                                         |

只有在终端里运行时才会询问，问过的在创建完以后给出等价的参数（如 `my-app --template vue-app`），下次加上就不用回答。CI、AI agent 和管道里，目录和 `--template` 都要写，否则直接报错：

```
加上 --template <模板>：没有终端（CI、agent、管道）时不能选择。可选的模板：
  vue-app  Vue 应用（Vite + Vue Router + Pinia + TanStack Query + vue-i18n）
```

`--help` 的原文、`--json` 的字段和退出码见 [创建项目的参考](/reference/create)。

## 模板从哪里来 {#ref}

默认拉取 [ruleo-templates](https://github.com/yue1123/ruleo-templates) 的 `main` 分支。要用某个分支、tag 或 commit 时，加上 `--ref`：

```sh
pnpm create @ruleo my-app -t vue-app --ref v1.2.0
```

commit 要写完整的 40 位 SHA，只写前几位会拉取失败。

用团队自己的模板时，用 `--source` 写它的 git 地址。也可以写本地目录，维护模板时用，见 [维护模板仓库](./templates#local)。

### 私有仓库 {#auth}

模板仓库用本机的 git 和已有的凭据（SSH key、credential helper）拉取，不用给 CLI 另外配 token。拉取失败时先试一下：

```sh
git ls-remote <模板仓库地址>
```

### 模板更新以后 {#after-update}

模板以后的改动不会自动进到已有的项目里。规则的更新靠升级 `@ruleo/*` 包的版本拿到；模板自己的文件（脚本、配置文件、`AGENTS.md`）改了，在终端里运行 ruleo 时会 [提示有更新](/cli/reference#template-notice)，带上改了什么的链接，再用 [`ruleo upgrade-template`](#upgrade) 合并进来。

### 项目记下了自己从哪来 {#provenance}

生成的项目在根目录的 `ruleo.config.ts` 里写着模板名，以及模板仓库的地址、ref 和提交：

```ts
export default defineConfig({
  template: {
    name: 'vue-app',
    source: 'git@git.example.com:web/templates.git',
    ref: 'main',
    commit: '4fd5cfa…',
  },
})
```

之后在项目里运行 [`pnpm ruleo generate`](/cli/reference#generate)（用生成器新建代码）时，不用再写 `--source`。从本地目录创建的，这里写的是本机的路径，给别人用之前换成 git 地址；地址里带着密码时不写。字段见 [参考](/reference/create#provenance)。

## 跟上新的模板 {#upgrade}

在项目根目录运行，工作区要先提交干净：

```sh
ruleo upgrade-template --check    # 只查有没有更新
ruleo upgrade-template            # 装在项目里的写 pnpm ruleo upgrade-template
ruleo upgrade-template --patch    # 只看改法，不改文件
```

它拿创建时的模板、新的模板和项目现在的文件三方合并，和 `git merge` 一个道理：

- 只动模板改过的文件，项目自己加的、模板没改的都不碰
- 模板改了、项目没改的，换成模板的；两边改了不同的地方，都保留
- 两边改了同一处算冲突，报出来并以退出码 1 结束，见下面
- 起始页、入口文件这类 [起始代码](/reference/create#starters)，你改过以后就不再动，只告诉你模板改了哪几个
- 项目里删掉的文件不会加回来

完成后用 `git diff` 看一遍，再 `pnpm install`、跑一次检查。它只改文件，不安装、不提交；不想要了照输出里的命令撤回。

### 有冲突时 {#upgrade-conflicts}

冲突和 `git merge` 的一样登记在 git 里，**没处理完提交不了**，不会不小心带进去。两种处理办法：

- **交给 AI**：命令最后给出一句话，问你要不要复制到剪贴板，粘贴给 AI 就行，不用转述报错：

  ```
  处理模板升级的冲突，先运行 pnpm ruleo upgrade-template --conflicts
  ```

  AI 运行它就能看到每处冲突两边各是什么、怎么处理。处理了一半也没关系，再运行一次只列剩下的

- **自己处理**：在编辑器里合并，处理好一个就 `git add` 一个

想少遇到冲突，就别改模板自带的 `docs/`，项目自己的约定写在 `AGENTS.md` 末尾，或者另建一篇。

项目没有记下模板提交时（从本地目录创建、又没写 `--ref`），要用 `--from <提交>` 告诉它项目是从哪一版创建的。没写仓库地址的加上 `--source`。完整的规则见 [参考](/reference/create#upgrade)。

## 目标目录 {#target}

- 目录名就是 `package.json` 的 `name`，只能用小写字母、数字和 `- . _ ~`，不能以 `.` 或 `_` 开头
- 目录必须不存在，或者是空目录
- 可以带路径，如 `work/my-app`，项目名取最后一段
- 写 `.` 是在当前的空目录里生成，项目名取当前目录的名字

目标目录不在任何 git 仓库里时，CLI 会顺便执行 `git init`（分支名是 `main`），因为 Git hooks 只能装在 git 仓库里。CLI 不会替你提交。

::: details 目标目录已经在一个 git 仓库里
CLI 不会再 `git init`，输出里多一行：

```
目标目录已经在一个 git 仓库里，没有执行 git init
```

这时生成的 `lefthook.yml` 不在仓库根目录，Git hooks 不会生效：lefthook 只读仓库根目录的配置。仓库根目录没有 `lefthook.yml` 时，`pnpm install` 还会在那里新建一份全是注释的示例文件，可以删掉。现在的模板是按「一个项目一个仓库」做的，要放进已有的仓库，Git hooks 得在仓库根目录另外接入，见 [接入 Git hooks](../git-hooks/setup)。
:::

## 模板一览 {#templates}

现在只有一个模板：`vue-app`，Vue 应用（Vite + Vue Router + Pinia + TanStack Query + vue-i18n）。React 应用、工具库、组件库的模板还在规划中。

所有模板都用 TypeScript，没有 JS 版本。用哪些工具由模板决定，创建时没有「不要 ESLint」这类开关，原因见 [调一条规则，不要关掉整个工具](../customize#no-switches)。

## 共享包发布之前怎么试用 {#before-publish}

发布之前，可以这样在本机完整试一遍。

`W` 指向 ruleo 仓库里检出最新 `main` 的那份代码，并且先在那里运行过 `pnpm install`（打包时要构建）。模板和共享包的版本要对得上：模板用到共享包的新选项时，旧代码打出来的包会让生成的项目通不过类型检查。

**1. 直接运行仓库里的 CLI 创建项目：**

```sh
W=<ruleo 仓库的路径>
node $W/packages/cli/src/bin.ts create my-app -t vue-app --source <模板仓库地址或本地目录>
cd my-app
```

`--source` 写本地目录时，用的是那个目录的工作区，包括还没提交的改动，但不包括被 `.gitignore` 忽略的文件。

**2. 把项目用到的共享包打成 tarball：**

```sh
REPO_PKGS=$(node -p "const p = require('./package.json'); Object.keys({ ...p.dependencies, ...p.devDependencies }).filter((n) => n.startsWith('@ruleo/')).map((n) => n.slice(7)).join(' ')")
REPO_PKGS="$REPO_PKGS templates"   # @ruleo/cli 依赖它，项目的 package.json 里没有写
mkdir -p /tmp/fe-tgz && for n in $(echo $REPO_PKGS); do (cd $W/configs/$n 2>/dev/null || cd $W/packages/$n; pnpm pack --pack-destination /tmp/fe-tgz); done
```

配置预设在 `configs/` 下，运行时的包在 `packages/` 下，两处都找。列表从项目的 `package.json` 里读，模板新用到一个共享包时不用改这一步；共享包自己依赖的、同样没发布的包读不到，要像 `templates` 这样补上。

**3. 用 `pnpm.overrides` 把共享包指到这些 tarball，再安装并检查：**

```sh
for n in $(echo $REPO_PKGS); do pnpm pkg set "pnpm.overrides.@ruleo/$n=file:$(ls /tmp/fe-tgz/ruleo-$n-[0-9]*.tgz)"; done
pnpm install && pnpm verify && pnpm dev
```

::: details 不要用 `link:` 直接指向包目录
那样依赖会从 ruleo 仓库的 `node_modules` 里解析，和发布后的情况不一样：实测 Stylelint 检查 `.vue` 时会报找不到 `postcss-html`。
:::

## 常见问题 {#faq}

报错的第一行写明了怎么改，全部报错见 [创建项目的参考](/reference/create#errors)。比如目录的两种报错：

```
my-app 不是空目录，换一个目录名或先清空它。
```

```
项目名 My App 不能作为 npm 包名：目录名就是项目名，只能用小写字母、数字和 - . _ ~。
```

参数写错时（比如 `--ref` 后面漏了值）也一样：

```
参数 --ref 后面要写值：pnpm ruleo create --ref <值>（模板仓库的分支、tag 或 commit，默认 main）；值以 - 开头时写成 --ref=值。
```

### 报「拉取模板仓库 … 失败」 {#fetch-failed}

```
拉取模板仓库 /Users/me/ruleo-templates 的 nope 失败，检查地址和 --ref 是否正确、本机能否访问这个仓库（如 git ls-remote /Users/me/ruleo-templates）。
致命错误：无法找到远程引用 nope
```

第二行起是 git 自己的报错。常见原因：`--ref` 写的分支或 tag 不存在、commit 没写全、地址写错、本机没有这个仓库的权限。按提示运行 `git ls-remote`，能列出分支就说明地址和权限没问题。

`--source` 写的是本地目录（`./`、`../` 开头或绝对路径）而目录不存在时，报的是另一句，括号里写明相对路径是从哪里算起的：

```
检查模板仓库的本地目录写对了没有：找不到 /Users/me/work/ruleo-templates（写的是 ./ruleo-templates，相对 /Users/me/work）。
```

## 下一步 {#next}

- [认识生成的项目](../project)：每个配置文件是什么、业务代码放在哪
- [维护模板仓库](./templates)：新增模板、修改模板里的文件
