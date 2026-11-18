# 设计总览

这一页讲这套基建整体上的设计思路：几个共享包为什么都长成现在这样。每个包具体的选型和取舍，记录在 [架构决策](./decisions/) 里。

## 约定写成检查，而不是文档 {#checks-over-docs}

只写在文档或 CLAUDE.md 里的约定，要靠人和 AI agent 自觉遵守。AI 写代码很快，但倾向于「哪里方便就怎么写」：组件里直接发请求、留一个 `any`、改了依赖忘了更新 lockfile。时间一长，约定还在，代码已经不照着做了。

所以每条能检查的约定都写成工具的规则：

| 约定                                        | 由谁检查                       |
| ------------------------------------------- | ------------------------------ |
| 只用命名导出、类型导入写 `import type` 等   | [ESLint](/guide/eslint/)       |
| 样式写对、属性按顺序、照顾减弱动态效果      | [Stylelint](/guide/stylelint/) |
| 代码按层组织，依赖只能从上往下              | [依赖检查](/guide/depcheck/)   |
| 别名只写一处、环境变量带类型                | [Vite](/guide/vite/)           |
| 不提交密钥、lockfile 跟着更新、提交信息规范 | [Git hooks](/guide/git-hooks/) |

agent 的指令和 skill 告诉它怎么做，检查则看做的结果：同样的改动每次得到同样的结果，人和 agent 写的代码过同一套检查。

## 报错写明怎么改 {#actionable-errors}

报错的读者不只是人，还有 agent。所以每条报错都要说明应该怎么改，而不只是说哪里不对：

- 本项目自己写的 lint 规则，报错带上原因，如「使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）」
- 依赖检查的每条规则，`comment` 就是报错，写明该把代码挪到哪一层
- 构建配置违反约定时，报错第一行是一句完整的修改方法
- Git hooks 失败时，第一行是一句完整的说明，接着写下一步执行什么命令

## 一份规则，项目只做覆盖 {#single-source}

规则做成 npm 包、各项目只引用它，是为了不让每个项目各配一份、越改越不一样。项目需要不同的做法时，在自己的配置里覆盖，而不是复制一份改：

- ESLint 的规则按顺序叠加，项目自己的配置排在后面，能覆盖前面所有的规则（见 [规则集的构成](/reference/eslint/ruleset#compose)）
- 构建配置只补缺省值，项目写了的原生字段一律生效
- Git hooks 用 `exclude_tags` 按规则关闭，项目自己的规则写在自己的 `lefthook.yml`

覆盖时用的都是工具原生的写法：Vite 配置仍然是原生的 `defineConfig`，stylelint 的选项沿用它自己的字段名。不需要学一套新的 API，工具的官方文档照样适用。

## 越早越快，越晚越全 {#layers}

同一套规则在四个地方运行，越靠前越快、范围越小（详见 [检查在哪里运行](/guide/workflow)）：

```mermaid
flowchart LR
  editor([编辑器<br/>当前文件，实时]) --> commit([git commit<br/>暂存的文件，几秒]) --> verify([pnpm verify<br/>整个项目]) --> ci([CI<br/>合并前的完整检查])
```

为了让前两道关卡足够快，大家愿意每次都跑：

- lint 由 oxlint（Rust 写的，很快）先跑一批常见规则，ESLint 再跑其余的，同一条规则只由一个工具执行（见 [与 oxlint 分工](/guide/eslint/oxlint)）
- 提交时只查这次的增量，类型检查只查受影响的包，完整检查交给 CI（见 [Git hooks 工作原理](./git-hooks/how-it-works#incremental)）
- 能自动修的直接修好，不让格式、import 顺序这类问题占用报错

## 收紧绕过检查的写法 {#no-bypass}

被检查拦住时，最省事的办法往往不是修好代码，而是让检查闭嘴：写个 `any`、加一行 `eslint-disable`、把失败的测试 `.skip` 掉、放宽 lint 配置。这类改动通常只有一行，agent 尤其容易走这条捷径。所以：

- 能禁止的禁止，禁止不了的要求写明原因，让它们在 review 时显眼（见 [规则集的构成：收紧绕过检查的写法](/reference/eslint/ruleset#no-bypass)）
- agent 改动 lint 配置、tsconfig、测试快照等关键配置时，要人确认后才能提交（见 [与 AI agent 协作](/guide/git-hooks/ai-agents#risky-paths)）

## 深入阅读 {#further}

- [Git hooks 工作原理](./git-hooks/how-it-works) 和 [设计理念](./git-hooks/principles)：hooks 里每条规则的顺序、范围和取舍
- [架构决策](./decisions/)：每个选型的背景、备选方案和代价，按时间记录修订
