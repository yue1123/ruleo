# Git hooks 常见问题

提交被拦下、想知道输出怎么读，先看 [日常使用：被拦下之后](./daily-use#blocked)。

## 安装与生效 {#install}

### 提交时什么都没输出，hooks 生效了吗？ {#no-output}

全部通过时本来就不输出。确认有没有装上：

```sh
ls .git/hooks/pre-commit   # 存在说明已安装
```

没有这个文件时，运行 `pnpm install` 或 `pnpm exec lefthook install`。想看每条规则是执行了还是被跳过了，见 [查看完整输出](./configuration#output)。

::: details `pnpm install` 报 `not a git repository`
`prepare` 里的 `lefthook install` 在 git 仓库之外会失败（中文环境下报的是「不是 git 仓库」），常见于 Docker 构建时没有复制 `.git` 目录。这类环境用 `pnpm install --ignore-scripts`。
:::

### 输出里多了几行不认识的内容 {#extra-output}

都是 lefthook 自己的输出，不影响提交：

- `│  > git show --no-patch --format="%P"` 开头的三行：仓库里还没有任何提交时才有，见 [快速开始](../getting-started#commit)
- `sync hooks: ✔️(pre-commit, commit-msg)`：改了 `lefthook.yml` 之后的第一次提交会多这一行

### 密钥扫描怎么打开 {#secrets}

生成的项目没有装 secretlint，`secrets` 这条规则会跳过，而且不提示。需要时装上它，不用改配置，下次提交就开始扫描：

```sh
pnpm add -D secretlint @secretlint/secretlint-rule-preset-recommend
```

::: details 提示「项目未使用 xxx，跳过」或「未安装 xxx」

- 「项目未使用 xxx，跳过」：项目没装这个工具，属于正常情况。只在 [完整输出](./configuration#output) 里看得到
- 「未安装 xxx，但根目录 package.json 中声明了它」：依赖没装，运行 `pnpm install`。这种情况会报错而不是跳过：悄悄跳过等于所有检查都没跑

:::

## 检查没有按预期运行 {#not-running}

### 提交 `.env` 被 `forbidden-files` 拦下 {#env}

`.env`、`.env.*`（`.env.example` 除外）里常有真实的密钥，所以不让提交。确认文件里只有可以公开的变量后（密钥放 `.env.local`，它已经在 `.gitignore` 里），在 `lefthook.yml` 里排除它：

```yaml
pre-commit:
  exclude:
    - '**/.env'
    - '**/.env.production'
```

排除之后所有规则都不再看这些文件，包括密钥扫描。

### 提交里有类型错误，却通过了 {#typecheck-skipped}

看项目根目录有没有 `pnpm-workspace.yaml`。单包项目里有这个文件时，hooks 把项目当成 monorepo，找不到子包就跳过类型检查，而且不提示。完整输出里是这一句：

```
暂存文件都不属于任何子包，跳过
```

这个文件常常是 `pnpm approve-builds` 生成的：`pnpm install` 结尾提示 `Ignored build scripts: core-js, lefthook.` 并建议运行它，不要照做。已经生成了的，把里面的设置挪到 `package.json` 的 `pnpm` 字段，再删掉这个文件。

### 改了 `lefthook.yml` 没生效 {#config}

- `extends` 的路径相对于仓库根目录，写错时被静默忽略。用 `pnpm exec lefthook dump` 看合并结果
- `output` 和共享规则的 `glob` 在项目里改不了，见 [查看完整输出](./configuration#output)、[加项目自己的关键路径](./configuration#risky-paths-local)

### `lefthook validate` 报错，但运行正常 {#validate}

多半是写了只有部分字段的同名规则来覆盖共享规则，比如只写 `name: eslint` 加一个 `skip`。改用 `exclude_tags` 或 `exclude`，见 [关闭规则](./configuration#disable)。

## AI agent {#agent}

### 在 Claude Code 里用 `!` 亲自提交，被 `risky-paths` 拦下 {#bang}

你被当成了 agent。加上 `LEFTHOOK_AGENT=0`，见 [怎么知道提交者是 agent](./ai-agents#detect)。

### `approve` 之后还是被拦下 {#approve-again}

确认之后暂存区又变了。看过新的改动后重新 `approve`，见 [被拦下之后](./ai-agents#approve)。

## 已知的局限 {#limits}

- 改了 `ts`、`vue`、`json` 文件的提交会多花几秒做类型检查。太慢时用 `exclude_tags: [typecheck]` 关掉，交给 CI
- hooks 可以被 `--no-verify` 跳过，不是安全边界
- `commit-body` 的上限（5 条）不能配置
- 只在 macOS 上测试过，Windows 未实测

::: details `risky-paths` 和识别 agent 的局限

- `risky-paths` 查不出删除关键配置文件、删除测试文件；新包里的配置和仓库的第一次提交不用确认，里面写了宽松的配置也不会拦
- 自动识别 agent 只在 Claude Code 上验证过

:::
