# @ruleo/turbo-discover

`turbo-discover`：扫描 Turborepo 仓库里所有包的脚本，按脚本实际做的事告诉你哪些值得放进 turbo、哪些配错了，并给出可以直接复制的改法。为什么这么做见文档站的「架构决策 → turbo 配置」（源文件 [`docs/design/decisions/turbo-discover.md`](../../docs/design/decisions/turbo-discover.md)）。

## 使用

1. 安装（装在仓库根目录，需要 `turbo` ≥ 2.11）：

   ```sh
   pnpm add -Dw @ruleo/turbo-discover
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

3. 想放进 `pnpm verify` 时，在根目录 `turbo.json` 加 `"//#turbo:check": { "cache": false }`，并把 `turbo:check` 加进 verify 的 `turbo run` 任务列表。

| 参数        | 作用                                        |
| ----------- | ------------------------------------------- |
| （无）      | 输出报告                                    |
| `--check`   | 有「配置可疑」时以 1 退出（配置写错时以 2） |
| `--json`    | 输出 JSON                                   |
| `--verbose` | 列出每个脚本的类别和判断依据                |

## 报告里的三类结论

| 结论       | 意思                                                      | `--check` 失败 |
| ---------- | --------------------------------------------------------- | -------------- |
| 配置可疑   | 写进了 turbo.json，但缓存、outputs 或 persistent 配错了   | 是             |
| 建议加入   | 检查或构建类的脚本，值得缓存但还没写进 turbo.json         | 否             |
| 需要人判断 | 自定义脚本（`node xxx.ts`）、不认识的工具，看不出该怎么配 | 否             |

## 人工判断

看不出来的脚本，判断后写进它所在包的 `package.json`：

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

可选值：`check`（只检查，不产出文件）、`persistent`（一直运行）、`side-effect`（改源码或有副作用）、`ignore`（不归 turbo 管）、`{ "category": "build", "outputs": [...] }`（产出文件）。`tools` 写在根目录时作用于所有包。

## 认识哪些工具

见 [`src/tools.ts`](./src/tools.ts) 的 `TOOLS`。新增工具时在那里加一条，并在 `test/tools.test.ts` 加用例。
