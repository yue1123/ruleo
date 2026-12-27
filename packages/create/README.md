# @ruleo/create

`pnpm create @ruleo`：从模板仓库（默认是 [ruleo-templates](https://github.com/yue1123/ruleo-templates)）创建项目，沿用 `@ruleo/*` 的统一规范（TS、lint、样式检查、依赖检查、Git hooks、测试）。

```sh
pnpm create @ruleo my-app --template vue-app
```

`--source` 换成你自己的模板仓库，git 地址和本地目录都行。

它等同于 `ruleo create`：这个包只把参数原样转给 `@ruleo/cli` 的 `create` 命令，提问、报错、输出和退出码都由 ruleo 给出。单独成包只因为 `pnpm create @ruleo` 只认这个包名。

参数、生成的项目里写着的模板来源（`ruleo.config.ts` 的 `template`）、报错见文档站的「参考 → 创建项目」（源文件 [`docs/reference/create.md`](https://github.com/yue1123/ruleo/blob/main/docs/reference/create.md)）；为什么这样拆见 [`docs/design/decisions/ruleo-cli.md`](https://github.com/yue1123/ruleo/blob/main/docs/design/decisions/ruleo-cli.md) 的「create 并进 ruleo」。
