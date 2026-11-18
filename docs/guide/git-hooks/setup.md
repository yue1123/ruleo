# 接入 Git hooks

按下面五步接入后，项目里每次 `git commit` 都会自动运行检查。

文档按 pnpm 项目编写，没有适配其他包管理器。monorepo 和单包项目的步骤一样，都在**项目根目录**操作。

## 1. 安装依赖 {#install}

```sh
pnpm add -D lefthook @ruleo/lefthook-config
```

再按项目实际使用的工具安装 `oxlint`、`eslint`、`stylelint`、`prettier`：装了哪个就跑哪个，没装的会跳过。需要密钥扫描时，再装 `secretlint` 和 `@secretlint/secretlint-rule-preset-recommend`（见 [Git hooks 规则：secrets](/reference/git-hooks/rules#secrets)）。monorepo 建议再装 `turbo`，类型检查只查受影响的包，还能命中缓存（见 [Git hooks 规则：typecheck](/reference/git-hooks/rules#typecheck)）。

这些工具都要装在项目根目录，规则直接从根目录的 `node_modules/.bin` 调用它们，不经过 `pnpm exec`。

::: details 为什么这些工具要自己装
「装了哪个就跑哪个」要靠你的项目装了什么来判断。如果本包把它们都装上，就分不清你的项目到底用不用它们。

本包在 `peerDependencies` 里声明了这些工具和支持的版本：

| 包                                                           | peer 类型 | 说明                 |
| ------------------------------------------------------------ | --------- | -------------------- |
| `lefthook`                                                   | 必需      | 运行 hooks           |
| `oxlint`、`eslint`、`stylelint`、`prettier`、`turbo`         | 可选      | 装了哪个就跑哪个     |
| `secretlint`、`@secretlint/secretlint-rule-preset-recommend` | 可选      | 密钥扫描，装了才扫描 |

pnpm 默认开启 `auto-install-peers`，会自动安装缺少的必需 peer（`lefthook`）；可选的 peer 不会自动安装，装了版本不匹配时会给出警告。仍然建议像上面那样显式安装 `lefthook`：关了自动安装时 pnpm 只会警告，不会帮你装。
:::

## 2. 引用共享配置 {#extends}

在项目根目录新建 `lefthook.yml`：

```yaml
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml
```

路径相对于项目根目录。写错时 lefthook 会静默忽略，所以写完用第 5 步确认一下。

## 3. 提供 typecheck 脚本 {#scripts}

pre-commit 的类型检查会调用你项目里 `package.json` 的 `typecheck` 脚本：

- monorepo 里写在每个包自己的 `package.json` 中，如 `"typecheck": "tsc -p tsconfig.json"`
- 单包项目写在根目录

没有这个脚本时，类型检查会跳过。

## 4. 自动安装 hooks {#auto-install}

在根 `package.json` 加一个 `prepare` 脚本：

```json
{
  "scripts": {
    "prepare": "lefthook install"
  }
}
```

然后执行一次 `pnpm install`。以后任何人 clone 项目、`pnpm install` 之后，hooks 就自动装进了 `.git/hooks`，不用每个人记得手动安装。

::: details 为什么不靠 lefthook 自带的 postinstall
lefthook 的 npm 包本身带了一个 `postinstall`，装完就会执行 `lefthook install`。但 pnpm 10 默认不运行依赖包的安装脚本，只提示 `Ignored build scripts: lefthook`，所以光装依赖不会装上 hooks。

pnpm 拦的只是依赖包的脚本，你项目自己的 `prepare` 照常执行。写在自己的 `package.json` 里也更直观：看一眼就知道 hooks 是怎么装上的。

另一种做法是在 `pnpm-workspace.yaml` 里用 `onlyBuiltDependencies: [lefthook]` 放行它的 postinstall，效果相同。
:::

::: warning 没有 `.git` 的环境
`lefthook install` 在 git 仓库之外会报错退出，`prepare` 失败会让 `pnpm install` 一起失败。典型场景是 Docker 构建时没有复制 `.git` 目录。这类环境用 `pnpm install --ignore-scripts` 跳过安装脚本。CI 里通常有 `.git`，不受影响。
:::

## 5. 确认生效 {#verify}

```sh
pnpm exec lefthook dump              # 查看合并后的完整配置，确认规则都在
git commit --allow-empty -m 'test'   # 应该被拦下
```

第二条命令应该被 `conventional-commits` 拦下：

```
提交信息第一行不符合 Conventional Commits：test
可用的 type：feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert
🥊 conventional-commits: 提交信息第一行需符合 Conventional Commits，例如：feat(web): 新增用户列表页
```

看到这段输出，说明接入完成。全部通过时 hooks 不输出任何内容，原因见 [设计理念：一份输出](/design/git-hooks/principles#output)。

::: tip 完整检查放在 CI
hooks 只检查每次提交的增量，不跑测试，也不检查没被改动波及的包。记得在远端的 CI 流水线里运行项目的完整检查（typecheck、lint、test）。
:::

## 下一步

- 了解提交时会发生什么、被拦下了怎么办：[日常使用](./daily-use)
- 不需要某条规则、想加项目自己的规则：[配置与定制](./configuration)
- 项目由 AI agent 参与开发：[与 AI agent 协作](./ai-agents)

## 卸载 {#uninstall}

```sh
pnpm exec lefthook uninstall
rm -f .git/info/lefthook.checksum
```

同时删掉 `prepare` 脚本，否则下次 `pnpm install` 又会装回来。

`.git/info/lefthook.checksum` 存在时，lefthook 认为 hooks 已经装过，配置一变就会自动重新同步 hooks，所以也要删掉。
