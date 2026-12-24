# Vite 常见问题

这一页收的是不报错、但结果和预期不一样的情况。看到 `ConventionsError` 时见 [处理 Vite 报错](./fixing)。

## 环境变量 {#env}

### `.env` 里写的 `false` 成了布尔值，我想要字符串 {#env-string}

解析是有意的：`true` / `false` 变成布尔值，数字变成数字，合法的 JSON 变成对象。完整的规则见 [conventions() 选项：env](/reference/vite/conventions#env)。

- 只是个别变量：在用到的地方写 `String(import.meta.env.VITE_X)`
- 整个项目都不要：`conventions({ env: false })`，值全是字符串，也不再生成类型

### 改了 `.env`，类型没变 {#env-stale}

类型文件在 `pnpm dev`、`pnpm build` 启动时生成，重新运行其中一个就会更新。`pnpm test` 只检查它有没有过期，不改写。

::: details dev 正在运行时改 `.env`
改 `.env`、`.env.development` 和它们的 `.local` 会让 Vite 自动重启，类型随之更新。改 `.env.production` 这类其他模式的文件不会重启，要手动重新运行。
:::

### 报错「Property 'VITE_X' does not exist on type 'ImportMetaEnv'」 {#env-local}

先看名字有没有写错：代码里只能用要提交的 `.env` 文件里有的变量。名字没错时，是这个变量不在这些文件里：

- **写在 `.env.local` 里的**：`*.local` 不提交，它的变量不写进要提交的类型文件。在 `.env.example`（或 `.env`）里写一行示例值，比如 `VITE_DEBUG_TOKEN=`
- **只由 CI 或插件给的**（如 `@vitejs/plugin-legacy` 的 `import.meta.env.LEGACY`）：在 `src/` 下自己建一个 `.d.ts` 补上，不要改生成的文件：

```ts
interface ImportMetaEnv {
  readonly VITE_COMMIT_SHA: string
}
```

### 测试里 `import.meta.env` 的值是字符串，或者 `vi.stubEnv` 不生效 {#env-vitest}

Vitest 里只有 `import.meta.env.VITE_X` 这种写法拿到的是解析后的值。整个 `import.meta.env` 对象、`import.meta.env['VITE_X']` 从 `process.env` 取值，仍是字符串。

解析后不是字符串的变量（布尔值、数字、JSON）在转换代码时就换成了字面量，和构建时一样，所以 `vi.stubEnv` 改不了它们。要在测试里换值，把读取环境变量的地方包成函数，在测试里 `vi.mock` 这个函数。原因见 [conventions() 选项：env](/reference/vite/conventions#env)。

### 想把类型文件放到别处 {#env-dts}

写 `conventions({ env: { dts: 'types/environment.d.ts' } })`，并确认新位置在 tsconfig 的 `include` 里，否则类型不生效。

## 路径别名 {#paths}

### 还能在 `vite.config.ts` 里写 alias 吗 {#alias}

能，只是不能和 tsconfig 的 `paths` 重复。和 `paths` 无关的别名照常写，比如 `lodash: 'lodash-es'`。

### tsconfig 用了 `references`，能识别吗 {#references}

能。检查别名时会读取 `tsconfig.json` 通过 `references` 引用的每个 tsconfig（如 create-vue 的 `tsconfig.app.json`）里的 `paths`。

## 构建元数据 {#metadata}

### `version` 是 `0.0.0` {#version}

`version` 取自离项目根目录最近的 `package.json`。`create-ruleo` 生成的项目里，这个字段本来就是 `0.0.0`，改成你的版本号即可。没写 `version` 时也是 `0.0.0`，不会再往上一层找。

### `commit` 是 `undefined` {#commit}

构建时拿不到 git commit，这个字段就省略了。刚生成的项目里是因为仓库还没有提交：`create-ruleo` 只做了 `git init`，做完第一次提交就有了。

::: details 已经有提交了，`commit` 还是 `undefined`
构建环境里没有 `.git`：比如从压缩包构建，或者 Docker 的构建上下文没带 `.git`。把 `.git` 带进去，或者在 `define` 里自己写 `__APP_METADATA__`，从 CI 的环境变量（如 `GITHUB_SHA`）取值。
:::

### 代码没改，每次构建的文件名 hash 都变了 {#hash}

引用了 `__APP_METADATA__` 的文件里有 `buildTime`，它每次构建都不一样。把引用集中到入口或一两个文件里，其他文件的 hash 就不受影响。完全不需要时写 `conventions({ metadata: false })`。

## 发版后自动刷新 {#chunk-reload}

### 发版后，用户还是遇到白屏 {#chunk-reload-blank}

先确认部署时 `index.html` 配了 `Cache-Control: no-cache`。没配时刷新拿到的还是缓存里的旧 `index.html`，旧文件照样找不到；刷新出来的页面再失败时脚本不再刷新，错误照常抛出。其他原因（开了 `legacy` 时的 IE 11、严格的 CSP）见 [conventions() 选项：chunkReload](/reference/vite/conventions#chunk-reload)。

### 页面自己刷新了一次 {#chunk-reload-refresh}

是 `chunkReload` 在起作用：加载旧版本的 chunk 失败了（通常是刚发了新版），刷新一次换成新版。不想要时写 `conventions({ chunkReload: false })`。

## 测试 {#testing}

### 新加的测试没有运行 {#not-run}

默认只运行 `src/**/*.test.{ts,tsx}`。`*.spec.ts` 和 `tests/` 目录下的测试要自己写 `test.include`，写法见 [conventions() 选项：testing](/reference/vite/conventions#testing-options)。

### `vite.config.ts` 里的 `test` 字段报类型错误 {#test-type}

报错是 `'test' does not exist in type 'UserConfigExport'`：文件第一行少了 `/// <reference types="vitest/config" />`，加上即可。`test` 字段的类型是 Vitest 加进去的，`@ruleo/vite-config` 不带它，见 [test 字段的类型](/reference/vite/conventions#testing-types)。

反过来，项目不用 Vitest 了、类型检查报 `Cannot find type definition file for 'vitest/config'`：删掉这一行。

## 其他 {#other}

### 不想要某个约定 {#disable}

写 `false` 关掉它，比如 `conventions({ metadata: false })`。每个约定关掉后会怎样，见 [conventions() 选项](/reference/vite/conventions)。
