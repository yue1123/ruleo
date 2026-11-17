# turbo-discover

`@ruleo/turbo-config` 提供命令 `turbo-discover`：扫描 Turborepo 仓库里所有包的脚本，按脚本实际做的事判断哪些值得放进 turbo、哪些配错了，并给出可以直接复制的改法。

它**不生成 turbo.json**，只给建议，turbo.json 仍然由人改。原因见 [架构决策：turbo 配置](/design/decisions/turbo-discover)。

只对 monorepo 有用，单包项目不需要。

## 什么时候跑 {#when}

**新增或改了 package.json 里的脚本之后**跑一次：

```sh
pnpm turbo:discover
```

turbo 只缓存写进 turbo.json 的任务，新加的检查或构建脚本不写进去就不会被缓存；写进去了但 `cache`、`outputs`、`persistent` 配错，缓存会给出错误的结果。没问题时输出是这样的：

```
扫描了 10 个包的 65 个脚本，turbo 配置没有发现问题。

其余 65 个脚本不需要改动（加 --verbose 查看每个脚本的判断依据）。
```

## 接入项目 {#setup}

1. 装在仓库根目录，需要 `turbo` ≥ 2.11：

   ```sh
   pnpm add -Dw @ruleo/turbo-config
   ```

2. 在根目录 `package.json` 加脚本：

   ```json
   {
     "scripts": {
       "turbo:discover": "turbo-discover",
       "turbo:check": "turbo-discover --check"
     }
   }
   ```

3. 接进 `pnpm verify`（可选）：在根目录 `turbo.json` 加一个不缓存的根任务，再把 `turbo:check` 加进 verify 的任务列表：

   ```json
   {
     "tasks": {
       "//#turbo:check": { "cache": false }
     }
   }
   ```

   ```json
   {
     "scripts": {
       "verify": "turbo run typecheck lint depcheck test turbo:check --continue --output-logs=errors-only"
     }
   }
   ```

   `--check` 只在「配置可疑」时失败，见下文。

## 报告里的三类结论 {#results}

| 结论       | 意思                                                      | `--check` 失败 |
| ---------- | --------------------------------------------------------- | -------------- |
| 配置可疑   | 写进了 turbo.json，但缓存、outputs 或 persistent 配错了   | 是             |
| 建议加入   | 检查或构建类的脚本，值得缓存但还没写进 turbo.json         | 否             |
| 需要人判断 | 自定义脚本（`node xxx.ts`）、不认识的工具，看不出该怎么配 | 否             |

「建议加入」不算失败：脚本不进 turbo 只是少了缓存，不会出错。

同名脚本在不同包里性质不同时（turbo 的任务配置按名字对所有包生效），报告会建议根目录 turbo.json 写多数包需要的配置，其余包在自己的 turbo.json 里用 `extends: ["//"]` 覆盖。

改 turbo.json 会被 Git hooks 的 `risky-paths` 拦下，agent 提交时要人确认，见 [与 AI agent 协作](/guide/git-hooks/ai-agents#risky-paths)。

## 参数 {#options}

| 参数        | 作用                                        |
| ----------- | ------------------------------------------- |
| （无）      | 输出报告                                    |
| `--check`   | 有「配置可疑」时以 1 退出（配置写错时以 2） |
| `--json`    | 输出 JSON                                   |
| `--verbose` | 列出每个脚本的类别和判断依据                |

## 写下人工判断 {#manual}

看不出来的脚本，判断后写进**它所在包**的 `package.json`，之后就不会再出现在「需要人判断」里：

```json
{
  "turboDiscover": {
    "scripts": {
      "typegen": "side-effect",
      "export": { "category": "build", "outputs": ["out/**"] }
    },
    "tools": { "my-generator": "check" }
  }
}
```

- `scripts` 按脚本名写
- `tools` 按工具名写，这个工具出现在哪个脚本里都按它判断；写在根目录的 `package.json` 时作用于所有包

可选值：

| 值                                          | 意思                         |
| ------------------------------------------- | ---------------------------- |
| `"check"`                                   | 只检查，不产出文件，可以缓存 |
| `{ "category": "build", "outputs": [...] }` | 产出文件，缓存时要带上产物   |
| `"persistent"`                              | 一直运行（dev server 等）    |
| `"side-effect"`                             | 改源码或有其他副作用，不缓存 |
| `"ignore"`                                  | 不归 turbo 管                |

判断写在 package.json 而不是 turbo.json，是因为 turbo.json 的 schema 不允许多余的字段；放在脚本旁边，改脚本的人也能看到。

## 判断不准的情况 {#limits}

- 产出目录按工具的默认值推断（vite 的 `dist`、vitepress 的 `.vitepress/dist`），在 `vite.config` 或 `tsdown.config` 里改过输出目录时会推断错，报告的依据里会写明「按默认值推断」。命令行写了 `--outDir` 时以命令行为准
- shell 写法只认常见的：命令替换、子 shell 直接归为「需要人判断」

认识哪些工具见 `packages/turbo-config/src/tools.ts` 的 `TOOLS`；新增工具的做法见 [维护各包](/contributing/)。
