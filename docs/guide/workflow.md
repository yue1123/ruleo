# 检查在哪里运行

接入之后，同一套规则会在四个地方运行：写代码时、提交时、手动跑完整检查时、合并前的 CI。越靠前越快、范围越小，越靠后越完整。各工具的「处理报错」页只讲自己那部分，这一页把它们放在一起。

```mermaid
flowchart LR
  editor([编辑器<br/>写代码时]) --> commit([git commit<br/>只查这次的增量]) --> verify([pnpm verify<br/>整个项目]) --> ci([CI<br/>合并前的完整检查])
  class commit ghHit
```

## 每道关卡跑什么 {#matrix}

| 检查                                            | 编辑器              | `git commit`（接入了 Git hooks） | `pnpm verify` 和 CI |
| ----------------------------------------------- | ------------------- | -------------------------------- | ------------------- |
| oxlint + ESLint                                 | 实时提示，保存时修  | 暂存的脚本文件，修复后重新暂存   | 整个项目，只检查    |
| stylelint                                       | 实时提示，保存时修  | 暂存的样式文件，修复后重新暂存   | 整个项目，只检查    |
| Prettier                                        | 保存时格式化        | 暂存的文件，格式化后重新暂存     | —                   |
| 类型检查                                        | 实时提示            | 暂存改动所在的包和依赖它们的包   | 所有包              |
| 依赖检查                                        | **不运行**          | **不运行**                       | 整个项目            |
| 测试                                            | 手动（Vitest 扩展） | **不运行**                       | 所有包              |
| 提交前的安全检查（禁止文件、密钥、lockfile 等） | —                   | 运行                             | —                   |
| 提交信息格式                                    | —                   | 运行                             | —                   |
| 构建约定（`conventions()`）                     | —                   | —                                | 读取 Vite 配置时    |

几点说明：

- **依赖检查不在编辑器和提交时运行**：dependency-cruiser 要读完整个项目才能判断，见 [处理依赖检查报错](./depcheck/fixing#where)
- **提交时只查增量**：pre-commit 为了几秒内完成，不跑测试、依赖检查和没被这次改动波及的包，原因见 [Git hooks 工作原理](/design/git-hooks/how-it-works#incremental)
- **构建约定**在 Vite 读取配置时检查（dev、build、跑测试都会读），违反约定直接报错，见 [处理 Vite 报错](./vite/fixing)
- 编辑器里需要装哪些扩展，见 [编辑器设置](./editor)

## 会不会改文件 {#fix}

| 在哪里                                            | 会改文件吗 | 用来做什么                     |
| ------------------------------------------------- | ---------- | ------------------------------ |
| 编辑器保存时                                      | 会         | 写代码时顺手修好               |
| `pnpm lint:fix`、`pnpm lint:style:fix`            | 会         | 修复能自动修的问题，报出剩下的 |
| `git commit`                                      | 会         | 修复结果直接进入这次提交       |
| `pnpm lint`、`pnpm lint:style`、`pnpm verify`、CI | 不会       | 只检查，有问题就失败           |

所以碰到 lint 报错时，先跑一次带 fix 的命令，再看剩下什么。`pnpm verify` 不能改文件，CI 和本地跑出来的结果才一致。

## 改完代码跑什么 {#after-change}

改完代码跑一次 `pnpm verify`。它把类型检查、lint、依赖检查、测试一起跑完，失败时也会跑完所有任务、只输出错误。本仓库根目录的写法：

```json
{
  "scripts": {
    "verify": "turbo run typecheck lint depcheck test turbo:check --continue --output-logs=errors-only"
  }
}
```

- `--continue`：一项失败不中断其他项，一次看到所有问题
- `--output-logs=errors-only`：只输出失败任务的日志
- `turbo:check` 是 [turbo-discover](./turbo) 的检查，只在 Turborepo 的 monorepo 里需要

单包项目没有 turbo 时，可以用 `pnpm run typecheck && pnpm run lint && pnpm run depcheck && pnpm run test` 代替，但前一项失败后面就不跑了。

各工具的脚本写法见各自的接入页：[ESLint](./eslint/setup#scripts)、[Stylelint](./stylelint/setup#scripts)、[依赖检查](./depcheck/setup#scripts)。
