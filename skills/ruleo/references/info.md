# info：看项目结构

只读，不检查。动手之前先看，不用自己翻目录猜。

```sh
pnpm ruleo info                 # 两块都看
pnpm ruleo info project         # 有哪些包、框架、各有什么脚本
pnpm ruleo info layers          # 分层表和目录约定
```

## info layers 怎么读

- 「分层」：每层的目录、放什么。标着（还没建）的目录，用到时再建
- 「可以引用」：这一层能引用哪些层，没列出来的就是不能。`import type` 也算
- 「其他约定」：某些目录只能被谁引用、页面拆出来的组件放哪

它读的是项目依赖检查的实际配置，所以和 `pnpm ruleo check depcheck` 拦的一致。项目的说明文档和它不一样时，以它为准。

显示「跳过」是项目没有配依赖检查；说读不出分层时，直接看项目的 `.dependency-cruiser.ts`。

加 `--json` 时，包在 `items[0].data.packages`（`name`、`dir`、`framework`、`scripts`）。
