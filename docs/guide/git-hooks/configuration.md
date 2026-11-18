# 配置与定制

默认配置不改也能用。需要调整时，都在使用方自己的 `lefthook.yml` 里、`extends` 那一行的下面写。

## 关闭规则 {#disable}

每条规则都带一个与文件同名的 tag，按 hook 用 `exclude_tags` 关闭：

```yaml
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml

pre-commit:
  exclude_tags: [lockfile, typecheck]
commit-msg:
  exclude_tags: [commit-no-co-author]
```

规则名（也就是 tag）见 [Git hooks 规则](/reference/git-hooks/rules)。另外有一个分组 tag：`lint` 同时对应 `oxlint`、`eslint`、`stylelint`。

::: warning 不要写只有部分字段的同名 job
例如只写 `name: eslint` 加一个 `skip`，想覆盖共享规则的某个字段。运行时能合并，但过不了 `lefthook validate`。用 hook 级别的选项（`exclude_tags`、`exclude`）代替。
:::

## 排除文件 {#exclude}

用 hook 级别的 `exclude`，对该 hook 的所有规则生效（`typecheck` 除外，它自己从 git 取文件）：

```yaml
pre-commit:
  exclude:
    - 'src/legacy/**'
    - '**/__fixtures__/**'
```

glob 按 `doublestar` 语义解释，与 `.gitignore` 一致：`**/x` 也匹配根目录的 `x`，`*` 不跨目录。这是入口里的全局设置，使用方写的 glob 也按这个语义。

::: tip
不要在同一个 job 里同时写 `x` 和 `**/x`：同一个文件会在文件列表里出现两次。
:::

::: details 为什么不用 lefthook 默认的匹配器
它的语义正好相反，`**/x` 匹配不到根目录的 `x`，`*` 会跨目录，每个模式都得写成 `{x,**/x}`。
:::

## 加项目自己的规则 {#custom-rules}

直接在使用方的 `jobs` 里写。合并后它们排在共享规则之前执行：

```yaml
pre-commit:
  jobs:
    # 改了 OpenAPI 定义却忘了重新生成接口类型
    - name: api-types-in-sync
      glob:
        - 'openapi.yaml'
        - 'src/api/generated/**'
      run: pnpm gen:api && git diff --exit-code --stat -- src/api/generated
      fail_text: '接口类型与 openapi.yaml 不一致，已用 pnpm gen:api 重新生成：检查 diff 后 git add src/api/generated'
```

写规则时记得加 `fail_text`，写下一步执行什么，不要复述问题。

## 加项目自己的关键路径 {#risky-paths-local}

`risky-paths` 规则在 agent 改动关键配置时要求人工确认（见 [与 AI agent 协作](./ai-agents#risky-paths)）。想让更多路径也走这个流程时，共享规则的 `glob` 覆盖不了（被 extends 的文件优先级更高），所以另写一个 job，`run` 照抄共享规则：

```yaml
pre-commit:
  jobs:
    - name: risky-paths-local
      glob:
        # 改了 CI 流水线、数据库迁移也需要人看一眼
        - '.github/workflows/**'
        - 'migrations/**'
      run: sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh check {staged_files}
      fail_text: '本次更改了关键配置（清单见上方），需要人工确认：…（参考 src/pre-commit/risky-paths.yml）'
```

- 使用方的 job 排在共享规则之前，满足「人工确认要在 lint、format 之前」的要求
- 一次 `approve` 对共享规则和这个 job 都有效

## 查看完整输出 {#output}

入口设置了 `output: [failure]`：全部通过时不输出，失败时只输出失败的规则。想看通过的规则输出了什么（比如「项目未使用 stylelint，跳过」），设置环境变量：

```sh
LEFTHOOK_OUTPUT=meta,summary,success,failure,execution_out git commit
```

或者写在个人的 `lefthook-local.yml`（不提交）里。在使用方的 `lefthook.yml` 里覆盖不了：被 extends 的文件优先级更高。

## 压缩产物 {#minified}

`oxlint`、`eslint`、`stylelint`、`format` 自动跳过直接提交的压缩产物（如 `jquery.min.js`、`vue.runtime.esm-browser.prod.js`），不需要配置。它们不是手写的代码，lint 只会报一堆错，格式化会把它们展开。两个条件都满足才算：

- 文件名里有单独的一段 `min` 或 `prod`（按点分隔：`admin.js`、`product.js` 不算）
- 内容确实压缩过：有超过 500 个字符的行（所以 `webpack.prod.js` 这类手写的配置文件照常检查）

`secrets` 仍然扫描它们。其他命名方式（如 `foo-min.js`）用 hook 级别的 `exclude` 补充。

## 改完配置后确认 {#check}

两个容易踩的地方：

- `extends` 中的路径相对于仓库根目录，不是相对于当前文件；写错时 lefthook 会静默忽略
- 工具都要装在仓库根目录：脚本从根目录的 `node_modules/.bin` 调用，不经过 `pnpm exec`

每次改完用下面的命令确认合并结果：

```sh
pnpm exec lefthook dump
```
