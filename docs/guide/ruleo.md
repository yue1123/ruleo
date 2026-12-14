# ruleo：一个命令跑检查

`pnpm ruleo check` 一次跑完类型检查、lint、依赖检查、Knip 和测试，查的和 `pnpm verify` 是同一批，但结果是统一的一种格式，能输出 JSON，还能只查这次改动影响到的包。主要是给 agent 用的：改一次、跑一次、照着结果再改。

::: tip 生成的项目里还没有带
`create-ruleo` 生成的项目暂时没有这个命令，要用先装 `@ruleo/cli`：单包项目 `pnpm add -D @ruleo/cli`，monorepo 装在根目录 `pnpm add -Dw @ruleo/cli`。
:::

## 跑一次 {#check}

```sh
pnpm ruleo check
```

每个单项一行，`✓` 通过、`✗` 发现问题。下面是一个只有 `typecheck` 和 `test` 两个脚本的单包项目：

```
✓ check.typecheck（check）
✓ check.lint（check）
  跳过：没有包提供 lint 脚本
✓ check.depcheck（check）
  跳过：没有包提供 depcheck 脚本
✓ check.knip（check）
  跳过：根目录的 package.json 没有 knip 脚本
✓ check.test（check）
✓ check.turbo（turbo-discover）
  跳过：没有 turbo.json
```

单项调用的是 `package.json` 里的**同名脚本**（`check.lint` 跑 `lint` 脚本），项目里没有这个脚本就跳过。括号里是这个单项来自哪个插件。

| 单项        | 跑什么                                                         |
| ----------- | -------------------------------------------------------------- |
| `typecheck` | 各包的 `typecheck` 脚本                                        |
| `lint`      | 各包的 `lint` 脚本                                             |
| `depcheck`  | 各包的 `depcheck` 脚本                                         |
| `knip`      | 根目录的 `knip` 脚本（它要看所有包之间的引用，只跑一次）       |
| `test`      | 各包的 `test` 脚本                                             |
| `turbo`     | [turbo 配置](./turbo) 有没有配错；没有 `turbo.json` 的项目跳过 |

有问题时，列出是哪个包，下面是工具自己的输出：

```
✗ check.typecheck（check）
  - 按下面的输出修复 根目录（my-app）的 typecheck 报错。
  根目录（my-app）：
    src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
✓ check.lint（check）
  跳过：没有包提供 lint 脚本
```

一项有问题不影响其他项，都会跑完。退出码：`0` 全部通过，`1` 有单项发现问题，`2` 命令本身出错（比如参数写错）。

::: warning 命令是 ruleo，不要写成 pnpm repo
包名是 `@ruleo/cli`，但命令叫 `ruleo`。`pnpm repo …` 会被 pnpm 转给 `npm repo`（打开某个 npm 包的仓库主页），跑不到这里。
:::

## 只查这次改动 {#changed}

```sh
pnpm ruleo check --changed
```

只在这次改动影响到的包里跑，改得少的时候快很多。只改了根目录的 `README.md` 时，什么都不用查：

```
✓ check.typecheck（check）
  跳过：这次改动没有影响到任何包
✓ check.lint（check）
  跳过：这次改动没有影响到任何包
```

「这次改动」和「影响到」是这样算的（要在 git 仓库里）：

| 问题             | 规则                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------- |
| 和什么比         | 当前分支从主分支分叉的地方。分支上已经提交的、还没提交的、还没 `git add` 的新文件都算    |
| 哪些包要查       | 改动的文件所在的包，加上依赖它们的包                                                     |
| 根目录的文件改了 | 不属于任何子包的文件（`pnpm-lock.yaml`、`turbo.json`、根目录的工具配置）改了，所有包都查 |
| 例外             | 根目录的文档（`*.md`）不算                                                               |

- 提交之后再跑，这次分支上的改动还在范围里，不会变成什么都不查
- 主分支按 `origin/HEAD`、`main`、`master` 的顺序找
- Knip 看的是整个仓库，只要有包受影响就整个跑一遍

::: info 为什么根目录的文件改了就查全部
根目录的配置说不清影响哪些包（`.oxlintrc.json` 影响所有包的 lint）。`--changed` 说通过、完整检查却失败，比多查几个包更糟。用了 Turborepo 的仓库里，没变的包直接命中缓存，多查的成本很低。详见 [架构决策：ruleo CLI](/design/decisions/ruleo-cli#revision-ruleo)。
:::

`--changed` 是为了快，不能代替完整的检查：提交前、交付前还是跑一次不带 `--changed` 的。

## 只跑某几项 {#items}

把单项的名字写在后面：

```sh
pnpm ruleo check typecheck lint
```

名字写错时会提示相近的：

```
check 里没有 typechek 这个单项，你是不是想写 typecheck：运行 pnpm ruleo check --help 查看所有单项。
```

## 给程序读 {#json}

每个命令都可以加 `--json`，stdout 上只有一份 JSON，日志都在 stderr：

```sh
pnpm ruleo check typecheck --json
```

```json
{
  "ok": false,
  "items": [
    {
      "name": "check.typecheck",
      "plugin": "check",
      "status": "issues",
      "durationMs": 568,
      "ok": false,
      "issues": [
        {
          "message": "按下面的输出修复 根目录（my-app）的 typecheck 报错。"
        }
      ],
      "data": {
        "script": "typecheck",
        "runner": "pnpm",
        "packages": [
          {
            "name": "my-app",
            "dir": ".",
            "ok": false,
            "output": "src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.\n"
          }
        ]
      },
      "text": "  根目录（my-app）：\n    src/count.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'."
    }
  ]
}
```

`data.packages` 里是每个包跑得怎么样，失败的带上工具的输出。每个字段的含义见 [参考：ruleo 的命令](/reference/ruleo#check-json)。

## 它怎么运行脚本 {#how}

```mermaid
flowchart LR
  c["pnpm ruleo check"] --> q{"根目录有<br/>turbo.json？"}
  q -->|有| t["turbo run 脚本名<br/>没变的包命中缓存"]
  q -->|没有| p["每个包里<br/>pnpm run 脚本名"]
  t --> r["每个包：通过 / 失败<br/>和工具的输出"]
  p --> r
  class r ghHit
```

- monorepo 里，根目录的同名脚本不跑：它一般是「跑全部包」的入口。例外是根目录本身就是应用的项目（没有 turbo，根目录 `package.json` 的 `dependencies` 用 `workspace:` 依赖了子包）
- 单项一个接一个跑，不同时起：每个工具自己就会用满 CPU

## 加自己的检查 {#plugins}

团队自己的检查可以写成插件，加进 `check`，和内置的单项一起跑、一起汇总。在项目根目录的 `ruleo.config.ts` 里注册：

```ts
import { defineConfig } from '@ruleo/cli'

import { i18n } from './scripts/repo/i18n/index.ts'

export default defineConfig({ plugins: [i18n()] })
```

插件只能新增命令和单项，不能替换、关掉内置的。插件 API 在 1.0 之前是实验性的，写法见 [实施方案的「插件 API」](/contributing/ruleo-cli#plugin-api)。

## 下一步 {#next}

- 每个命令的参数、输出和报错：[参考：ruleo 的命令](/reference/ruleo)
- 检查 monorepo 的 turbo 配置：[turbo-discover](./turbo)
- 每项检查在什么时候运行：[日常开发流程](./workflow)
