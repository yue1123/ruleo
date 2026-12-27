# deps：升级依赖、提取 catalog

## 升级

1. 看能升什么，不改文件：

   ```sh
   pnpm ruleo deps list
   ```

   | 分组       | `--json` 的 `status` | 怎么办                                                |
   | ---------- | -------------------- | ----------------------------------------------------- |
   | 可以直接升 | `compatible`         | 不跨大版本，可以升                                    |
   | 大版本     | `major`              | 先看 changelog 有没有影响到项目的改动，和用户确认     |
   | 暂时不能升 | `blocked`            | 会和别的依赖冲突，后面写着是谁不允许，不要强行升      |
   | 要手动改   | —                    | 在 `manual` 里：版本写在 `overrides` 等地方，告诉用户 |

   同一个依赖可能两条都有：现在的大版本里有新版（可以直接升），另外还有新的大版本。

2. 选一种写法升级，没有终端时必须写一种：

   ```sh
   pnpm ruleo deps update vue vite        # 升写明的到最新，会跨大版本；可以用 * 匹配："@vue/*"
   pnpm ruleo deps update vue --minor     # 只升到现在的大版本里最新的
   pnpm ruleo deps update --minor         # 全部不跨大版本的
   pnpm ruleo deps update --all           # 连大版本一起，用户明确要求时才用
   ```

   加 `--patch` 先看改动，不写文件、不安装。

3. 它会自己运行 `pnpm install`，失败时改过的文件和 lockfile 都还原，不用再手动装。

4. 运行 `pnpm ruleo check`，确认没有升坏。

版本写在 catalog 里的，它改 `pnpm-workspace.yaml`，各包里的 `catalog:` 不动。

## 提取到 catalog

几个包都写了同一个依赖时，把版本挪到 `pnpm-workspace.yaml`，以后只改一处：

```sh
pnpm ruleo deps catalog                  # 没有终端时只列出可以提取的，不改文件
pnpm ruleo deps catalog vue              # 提取写明的
pnpm ruleo deps catalog --all            # 提取全部版本一致的
pnpm ruleo deps catalog semver --highest # 版本不一致的，统一成最高的
```

`--highest` 会让有的包换版本，先告诉用户哪些包会变。

## 提交时

`pnpm-workspace.yaml` 是关键配置，agent 提交时可能被 Git hooks 拦下：停下来把改动和理由告诉用户，由用户确认，不要绕过。
