# 报错是谁报的、怎么改

## 包和检查的对应关系

| 包                        | 管什么                                   | 命令              | 项目里的配置                         |
| ------------------------- | ---------------------------------------- | ----------------- | ------------------------------------ |
| `@ruleo/eslint-config`    | 代码规则（oxlint 先跑，再 ESLint）       | `pnpm lint`       | `eslint.config.ts`、`.oxlintrc.json` |
| `@ruleo/stylelint-config` | 样式                                     | `pnpm lint:style` | `stylelint.config.ts`                |
| `@ruleo/depcruise-config` | 分层、循环依赖、依赖是否声明             | `pnpm depcheck`   | `.dependency-cruiser.ts`             |
| `@ruleo/ts-config`        | 严格的类型检查                           | `pnpm typecheck`  | `tsconfig.json`                      |
| `@ruleo/vite-config`      | 构建约定：路由、环境变量类型、测试默认值 | `pnpm build`      | `vite.config.ts`                     |
| `@ruleo/lefthook-config`  | 提交和推送时的检查                       | `git commit`      | `lefthook.yml`                       |
| `@ruleo/frame`            | 逐帧执行（运行时依赖）                   | —                 | —                                    |

Knip（没人用的代码）和 x18n（文案）是第三方工具，配置在 `knip.config.ts`、`x18n.config.json`。

## 处理顺序

1. `pnpm lint:fix`，样式用 `pnpm lint:style --fix`：import 顺序、`import type`、没用到的 import 会自动修好
2. 读剩下的报错。分层和 hooks 的报错写明了该怎么改，照着做
3. 都没有问题以后再看 `pnpm knip`：功能写到一半时它会报还没接上的文件，不用急着处理

## 模板已知问题的统一写法

这几处是模板或规则本身的缺口，每个项目都会遇到。统一按下面写，不要各自发明；模板修好以后本节会删掉。

- **测试里一调接口就报 `Failed to parse URL from /api/…`**（2026-12-25 以前生成的项目）：Node 的 `Request` 不认相对地址。在 `src/api/http.ts` 的 `createHttp({ … })` 里加一行 `baseUrl: location.origin`，浏览器里行为不变。不要改 `test-setup.ts`，也不要改写 `prefix`
- **`snake_case` 报 `naming-convention`**：属性名可以照后端写成 `snake_case`，变量名、参数名不行。解构时改名：`const { user_name: userName } = user`；不要改接口字段，也不要改成 `Record<string, …>` 丢掉类型
- **类型检查说某个 API 不存在（TS2550）**：类型库到 ES2023 为止。`toSorted`、`toReversed` 可以用；`Object.groupBy`、`Promise.withResolvers`、`Set#intersection` 用不了，分组用 es-toolkit 的 `groupBy`。不要改 `tsconfig.json`
- **Knip 提示从 `knip.config.ts` 删掉 `es-toolkit` 或 `@ruleo/frame`**（老项目，新模板已关掉这类提示）：只是提示，不影响通过。这个文件是关键配置，不要动，告诉用户即可
- **测试里上传文件报 `Premature close`、`RequestContentLengthMismatchError`**（2026-12-25 以前生成的项目）：在 `src/test-setup.ts` 开头加一行 `import '@ruleo/vite-config/jsdom-form-data'`，mock 里就能读 `request.formData()`；提示找不到这个入口时，先升级 `@ruleo/vite-config`

## 容易卡住的几种

| 报错                        | 改法                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| typecheck 说路由名不存在    | 先跑一次 `pnpm build` 重新生成 `src/route-map.d.ts`                                      |
| 测试报生成的文件过期了      | 跑一次 `pnpm build`，把变了的文件一起提交                                                |
| `antfu/top-level-function`  | 顶层函数用 `function` 声明，不用箭头函数赋值                                             |
| `unicorn/name-replacements` | 变量名不用缩写：`e` → `event`、`params` 等按提示改全称                                   |
| `unicorn/no-null`           | 自己的代码用 `undefined`；接口返回的 `null` 用 `??` 给默认值；测试和 `src/mocks/` 里不查 |
| `unicorn/no-array-sort`     | 用 `toSorted(compare)`，不改动原数组                                                     |
| `vue/require-prop-comment`  | 每个 prop 上面写一行 `/** 说明 */`                                                       |
| `knip` 报没人用的导出       | 只在本文件用的去掉 `export`；真没人用的删掉。不加忽略，不加 `@public`                    |
| 提交时说有没暂存的改动      | 类型检查读的是磁盘上的文件：把相关改动一起 `git add`，或先 `git stash -k -u`             |
| `lockfile`                  | 改了 `package.json` 后 `pnpm install`，再把 `pnpm-lock.yaml` 一起暂存                    |
| 提交信息被拒                | `feat: 一句话`；有正文时空一行、用 `- ` 列表、最多 5 条；不加 `Co-Authored-By`           |
