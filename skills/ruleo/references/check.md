# check：跑检查

```sh
pnpm ruleo check --changed            # 只查这次改动影响到的包，改的过程中用
pnpm ruleo check typecheck lint       # 只跑某几项，也可以加 --changed
pnpm ruleo check                      # 全部，交付前用
```

每项调用各包 `package.json` 里的同名脚本：`typecheck`、`lint`、`lint:style`、`depcheck`、`knip`、`test`、`i18n`；`turbo` 查 turbo 配置。插件可以加别的，以 `pnpm ruleo check --help` 为准。

## 读结果

| 开头 | 意思                                                       |
| ---- | ---------------------------------------------------------- |
| `✓`  | 通过，或者跳过了（下一行写着原因）。跳过不等于通过，看一眼 |
| `⚠`  | 通过，但有警告                                             |
| `✗`  | 发现问题，下面是哪个包、工具的原始输出                     |
| `!`  | 这一项自己没跑起来（工具没装等），先修环境，不是代码的问题 |

一项失败不影响其他项，一次能看到全部问题。加 `--json` 时，失败的包和输出在 `items[].data.packages[]` 的 `ok`、`output` 里，`items[].data.skipped` 是跳过的原因。

## 修的顺序

1. 能自动修的先自动修：项目里一般有 `lint:fix` 脚本
2. 先修 `typecheck`，再修 `lint`、`depcheck`、`test`；`knip` 最后看，功能写到一半时它会报还没接上的文件
3. 只重跑失败的那几项，都过了再完整跑一次

修代码，不要为了通过去改检查的配置。

## 注意

- `--changed` 从当前分支离开主分支的地方算起：已经提交的、没提交的、新文件都算，再加上依赖这些包的包。根目录的配置改了时查全部
- `--changed` 不能代替交付前的完整检查
- 项目规定了交付前跑哪个命令（如 `pnpm verify`）的，仍然跑那个：里面可能有 `check` 没有的，比如浏览器测试
