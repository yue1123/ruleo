# 配置与定制

默认配置不改也能用。需要调整时，都写在项目的 `lefthook.yml` 里、`extends` 那一行的下面。

AI agent 改这个文件时要人确认，见 [与 AI agent 协作](./ai-agents#risky-paths)。

## 关闭规则 {#disable}

规则名就是 tag，按 hook 用 `exclude_tags` 关闭：

```yaml
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml

pre-commit:
  exclude_tags: [lockfile, typecheck]
commit-msg:
  exclude_tags: [commit-no-co-author]
pre-push:
  exclude_tags: [linear-history]
```

规则名见 [Git hooks 规则](/reference/git-hooks/rules)。另有一个分组的 tag：`lint` 同时关掉 `oxlint`、`eslint`、`stylelint`。

不要写一条同名规则去覆盖共享规则的某个字段，见 [Git hooks 常见问题](./faq#validate)。

## 排除文件 {#exclude}

```yaml
pre-commit:
  exclude:
    - 'src/legacy/**'
    - '**/__fixtures__/**'
```

- glob 的写法和 `.gitignore` 一致：`**/x` 也匹配根目录的 `x`，`*` 不跨目录
- 类型检查不看这份排除：只要这次提交里还有没被排除的文件，`typecheck` 照常查整个项目（monorepo 里是受影响的包），被排除的文件里有类型错误照样会报
- 只暂存了被排除的文件时，提交时的检查全部不运行

::: details 压缩产物不用排除
`jquery.min.js` 这类直接提交的压缩产物，lint 和格式化会自动跳过。条件是文件名里有单独的一段 `min` 或 `prod`（`admin.js`、`product.js` 不算），并且内容里有超过 500 个字符的行（手写的 `webpack.prod.js` 照常检查）。其他命名方式（如 `foo-min.js`）用上面的 `exclude` 补充。
:::

## 加项目自己的规则 {#custom-rules}

写在 `jobs` 里。它们排在共享规则之前执行：

```yaml
pre-commit:
  jobs:
    # 改了 OpenAPI 定义却忘了重新生成接口类型（gen:api 是项目自己的脚本）
    - name: api-types-in-sync
      glob:
        - 'openapi.yaml'
        - 'src/api/generated/**'
      run: pnpm gen:api && git diff --exit-code --stat -- src/api/generated
      fail_text: '接口类型与 openapi.yaml 不一致，已用 pnpm gen:api 重新生成：检查 diff 后 git add src/api/generated'
```

`fail_text` 写下一步做什么，不要复述问题：被拦下的人和 agent 看到的就是这一句。

## 改完配置后确认 {#check}

```sh
pnpm exec lefthook dump
```

它打印合并后的完整配置。`extends` 的路径写错时 lefthook 不报错，规则只是静默不生效，所以每次改完都看一眼。

## 查看完整输出 {#output}

默认只输出失败的规则。想确认某条规则是执行了还是被跳过了，设置环境变量：

```sh
LEFTHOOK_OUTPUT=meta,summary,success,failure,execution_out git commit
```

输出里会列出每条执行过的规则和它的耗时，以及「项目未使用 secretlint，跳过」这类说明。没有列出来的规则，是这次暂存的文件里没有它要看的。

想每次都看到，写进个人的 `lefthook-local.yml`（加进 `.gitignore`，不要提交）：

```yaml
output: [meta, summary, success, failure, execution_out]
```

写在项目的 `lefthook.yml` 里不生效：被 `extends` 的文件优先级更高。

## 加项目自己的关键路径 {#risky-paths-local}

少数项目才需要。`risky-paths` 在 agent 改动关键配置时要人确认，见 [与 AI agent 协作](./ai-agents#risky-paths)。想让更多路径也走这个流程，另写一条规则，`run` 照抄共享规则：

```yaml
pre-commit:
  jobs:
    - name: risky-paths-local
      glob:
        # 改了 CI 流水线、数据库迁移也要人看一眼
        - '.github/workflows/**'
        - 'migrations/**'
      run: sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh check {staged_files}
      fail_text: '本次更改了关键配置（清单见上方），需要人工确认：停下来把清单和每处的理由告诉用户，由用户运行 sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh approve 后再重新提交。不要自己运行 approve'
```

- 共享规则自己的 `glob` 在项目里改不了，所以要另写一条
- 一次 `approve` 对共享规则和这条规则都有效
- 两条规则都命中时，先拦下的是这一条，`approve` 开头单独列出的只有它命中的文件，其余的在下面的全部改动里
