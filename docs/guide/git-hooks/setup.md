# 接入 Git hooks

新建项目不用照这页做：用 [`create-ruleo` 创建](../getting-started) 的项目已经配好了。这一页给已有的项目用，一次接入全部共享配置见 [接入已有项目](../existing-project)。

下面几步都在项目根目录操作，第 5 步在代码平台上设置。

## 1. 安装依赖 {#install}

```sh
pnpm add -D lefthook@~2.2.2 @ruleo/lefthook-config
```

lint 和格式化的规则是装了哪个工具就跑哪个：项目里装了 `oxlint`、`eslint`、`stylelint`、`prettier` 中的哪几个，提交时就跑哪几条，没装的跳过。

需要密钥扫描时再装 `secretlint`，见 [密钥扫描怎么打开](./faq#secrets)。

::: info 为什么写死版本
lefthook 要装 2.2.x：2.3.2 起失败时第一行固定是 `│ <规则名> › exit status 1`，VS Code 的弹窗只显示第一行，看不到原因，也没有选项能关掉。详见 [架构决策](/design/decisions/git-hooks)。
:::

## 2. 引用共享配置 {#extends}

新建 `lefthook.yml`：

```yaml
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml
```

路径相对于项目根目录。写错时 lefthook 不报错，规则只是静默不生效，所以写完用第 4 步确认一下。

## 3. 添加脚本 {#scripts}

在 `package.json` 里加两个脚本，然后执行一次 `pnpm install`：

```json
{
  "scripts": {
    "prepare": "lefthook install && git config pull.rebase true",
    "typecheck": "vue-tsc -p tsconfig.app.json && tsc -p tsconfig.node.json"
  }
}
```

- `prepare`：每次 `pnpm install` 之后把 hooks 装进 `.git/hooks`，新同事 clone 项目后不用多做一步。后半段让这个仓库的 `git pull` 用 rebase，不产生合并提交，见 [保持提交历史是一条直线](./linear-history#pull)
- `typecheck`：提交时的类型检查调用的就是它，名字不能改。React 项目把 `vue-tsc` 换成 `tsc`。没有这个脚本时，类型检查会跳过

::: info 为什么要自己写 prepare
lefthook 的 npm 包自带安装脚本，但 pnpm 10 默认不运行依赖包的安装脚本，只提示 `Ignored build scripts: lefthook`。项目自己的 `prepare` 照常执行，所以 hooks 靠它安装，这条提示不用理会。详见 [架构决策：Git hooks](/design/decisions/git-hooks)。
:::

::: warning 没有 `.git` 的环境
比如 Docker 构建时没有复制 `.git`：`lefthook install` 会失败，用 `pnpm install --ignore-scripts`。
:::

## 4. 确认生效 {#verify}

```sh
pnpm exec lefthook dump              # 查看合并后的完整配置，确认规则都在
git commit --allow-empty -m 'test'   # 应该被拦下
```

第二条命令应该被 `conventional-commits` 拦下：

```
提交信息第一行不符合 Conventional Commits：test
可用的 type：feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert

exit status 1
🥊 conventional-commits: 提交信息第一行需符合 Conventional Commits，例如：feat(web): 新增用户列表页 (0.03 seconds)
```

看到这段输出，说明接入完成。全部通过时 hooks 不输出任何内容。

hooks 只查每次提交的增量。记得在 CI 里跑完整检查 `pnpm verify`，见 [日常开发流程](../workflow#matrix)。

## 5. 设置代码平台 {#platform}

推送时的 `linear-history` 只能提前提醒，要保证主分支上没有合并提交，得在 GitHub 或 GitLab 上限制合并方式，照 [保持提交历史是一条直线：代码平台的设置](./linear-history#platform) 做一次。项目不需要这条约束时，[关掉它](./linear-history#disable)。

::: details monorepo 里的差别

- `lefthook.yml`、`prepare` 脚本和 `oxlint`、`eslint` 这些工具都放在仓库根目录：规则直接从根目录的 `node_modules/.bin` 调用它们
- `typecheck` 脚本写在每个包自己的 `package.json` 里，提交时只查受影响的包
- 建议再装 `turbo`：没变化的包直接命中缓存，见 [Git hooks 规则：typecheck](/reference/git-hooks/rules#typecheck)

:::

::: details 卸载

```sh
pnpm exec lefthook uninstall
```

同时删掉 `prepare` 脚本，否则下次 `pnpm install` 又会装回来。

:::

## 下一步 {#next}

- 提交时会发生什么、被拦下了怎么办：[日常使用](./daily-use)
- 关掉某条规则、加项目自己的规则：[配置与定制](./configuration)
- 项目里有 AI agent 在写代码：[与 AI agent 协作](./ai-agents)
