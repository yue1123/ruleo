# Vite 常见问题

## 环境变量 {#env}

### `.env` 里写的 `false`，代码里变成了布尔值？

是的，这是 `env` 约定有意的行为：`true` / `false` 解析成布尔值，数字解析成数字，合法的 JSON 解析成对象。原因和完整规则见 [约定详解：env](/reference/vite/conventions#env)。

想要字符串时：

- 只是个别变量：目前没有按变量关闭解析的选项，在用到的地方用 `String(import.meta.env.VITE_X)` 转回字符串
- 整个项目都不要：`conventions({ env: false })`，回到 Vite 默认的「全是字符串」，也不再生成类型

版本号这类值不用担心：`1.10`、`0123` 转成数字会丢信息，会保持字符串。

### 改了 `.env`，类型没变？

类型文件在 `pnpm dev`、`pnpm build`、`pnpm test` 读取配置时生成，改了 `.env` 后重新运行其中一个就会更新。

dev server 正在运行时，改当前模式会读取的文件（`.env`、`.env.development` 和它们的 `.local`）会让 Vite 自动重启，类型随之更新；改 `.env.production` 这类其他模式的文件不会触发重启，要手动重新运行。

### `.env.local` 里的变量没有类型？

`*.local` 文件是个人的本地配置，不提交，所以它的变量不会写进要提交的类型文件，否则别人拉下代码后类型里会有他没有的变量。

需要类型时，在 `.env.example`（或 `.env`）里写一个示例值：

```sh
# .env.example
# 个人的接口调试 token，在 .env.local 里填真实的值
VITE_DEBUG_TOKEN=
```

### `src/environment.d.ts` 要提交吗？

要。类型检查和 AI agent 都靠它知道项目里有哪些环境变量、是什么类型。CI 里 build 时会根据提交的 `.env` 文件重新生成，内容一样就不会改动文件。

### 不想把类型文件放在 `src/`？

用 `conventions({ env: { dts: 'types/environment.d.ts' } })` 换个位置，并确认它在 tsconfig 的 `include` 里，否则类型不生效。

## 路径别名 {#paths}

### 为什么不能在 `vite.config.ts` 里写 alias？

能写，只是不能和 tsconfig 的 `paths` 重复。重复的别名是两份需要手动同步的配置，改一处忘一处时，类型检查和打包会解析到不同的文件，而且不会有任何报错。和 `paths` 无关的别名（如 `lodash: 'lodash-es'`）照常写。

### tsconfig 用了 references（如 create-vue 的结构），能识别吗？

能。别名重复的检查会从项目根目录的 `tsconfig.json` 出发，读取它通过 `references` 引用的每个 tsconfig 里的 `paths`。

## 构建元数据 {#metadata}

### `__APP_METADATA__.commit` 是 `undefined`？

构建时不在 git 仓库里，比如从压缩包、或者没有 `.git` 目录的 Docker 构建上下文里构建。这种情况下拿不到 commit，就省略这个字段。需要它时，把 `.git` 带进构建环境；或者在 `define` 里写自己的 `__APP_METADATA__`，从 CI 的环境变量（如 `GITHUB_SHA`）取值。

### 代码没改，每次构建的文件名 hash 还是变了？

引用了 `__APP_METADATA__` 的文件里有 `buildTime`，每次构建时间都不一样，所以产物内容和 hash 都会变。把对 `__APP_METADATA__` 的引用集中到入口或一两个文件里，其他文件的 hash 就不受影响。完全不需要时写 `metadata: false`。

### `version` 显示 `0.0.0`？

从项目根目录往上找不到带 `version` 字段的 `package.json`。给应用的 `package.json` 加上 `version`。

## 其他 {#other}

### 怎么临时生成体积分析报告？

在配置里写 `analyze: process.env.ANALYZE === '1'`，然后运行 `ANALYZE=1 pnpm build`，报告在 `node_modules/.cache/analyze/stats.html`。本包不会自己读环境变量，开关只看 `vite.config.ts` 里写了什么，这样读配置文件就知道哪些功能开着。

### 不想要某个约定？

写 `false` 关闭它，比如 `conventions({ paths: false, metadata: false })`。每个约定为什么默认开启、关闭后会怎样，见 [约定详解](/reference/vite/conventions)。

### 本包的配置和我写的配置冲突，以谁为准？

以你写的为准。两个插件只补你没写的字段，你在 `vite.config.ts` 里写的原生字段一律生效。唯一的例外是会导致结果出错的写法（别名重复、同一个插件加了两次），这些会直接报错，见 [处理报错](./fixing)。
