# TypeScript 配置

- 状态：已采纳
- 日期：2026-11-04（2026-11-08 修订：开启 `incremental`）

## 背景

类型系统是给人和 AI 的第一道反馈。配置越严格，越多问题能在写代码时被发现，而不是在运行时。同时项目里的配置文件、脚本也希望享受类型检查。

## 决策

- 共享配置放在 `packages/tsconfig/`：`base.json`、`node.json`、`react-app.json`、`react-library.json`
- 开启 `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`isolatedModules`
- 所有配置和脚本都用 TS 写（`eslint.config.ts`、`vite.config.ts`、`packages/eslint-config/**/*.ts`）
- 每个包两个 tsconfig：`tsconfig.json` 管 `src/`（浏览器，无 Node 类型），`tsconfig.node.json` 管配置文件（Node）
- `packages/eslint-config` 在仓库内不构建，由 Node 原生类型擦除直接运行（`erasableSyntaxOnly` + `allowImportingTsExtensions`）；发布到 npm 时用 tsdown 构建，产物通过 `publishConfig.exports` 替换源码入口（2026-11-12 修订）
- TypeScript 固定为 `~6.0`
- 开启 `incremental`：`base.json` 的 `tsBuildInfoFile` 是 `${configDir}/node_modules/.cache/tsc/tsconfig.tsbuildinfo`，`node.json` 的是 `tsconfig.node.tsbuildinfo`

## 原因

- **`noUncheckedIndexedAccess`**：数组下标、Record 取值的结果带上 `undefined`，逼着代码处理"取不到"的情况，这是运行时错误的常见来源。
- **`verbatimModuleSyntax`**：类型导入必须写 `import type`，编译结果可预测，也和 Node 类型擦除、各类单文件转译器兼容。
- **浏览器 / Node 分开两个 tsconfig**：`src/` 里误用 `process`、`fs` 等 Node API 会直接报类型错误。
- **Node 原生类型擦除**：eslint-config 在仓库内不需要 tsx / ts-node / 构建步骤，配置和脚本由 `node` 直接运行。代价是只能用可擦除语法，相对导入必须带 `.ts` 后缀。
- **发布时构建**：Node 不对 `node_modules` 里的 `.ts` 做类型擦除（`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`），使用方用 `eslint.config.js` / `.mjs` 时直接加载源码会失败；`eslint.config.ts` 虽然能经 jiti 加载，也要每次现场转译。所以发布的是 tsdown 构建的 `dist/`。仓库里感觉不到这个问题：workspace 软链接的真实路径不在 `node_modules` 下，由 `test/package.test.ts` 打包安装后真实运行来兜底。
- **`incremental`**：pre-commit 会对受影响的包跑 typecheck（见 [Git hooks](./git-hooks)），Turborepo 缓存没命中时（包里任何文件变了），tsc 只重新检查变化的部分。`tsBuildInfoFile` 必须用 `${configDir}`：共享配置里的相对路径按共享包自己的目录解析，不加的话所有包会写同一个文件。放在 `node_modules/.cache/` 下，已被 gitignore，也不算 Turborepo 的输入
- **固定 TS `~6.0`**：typescript-eslint 目前还不支持 TS 7，升级会导致类型感知的 lint 失效。

## 代价与约束

- 不能用 `enum`、`namespace`、参数属性（在 eslint-config 包内）。
- 不要用 `baseUrl`（TS 6 已废弃），`paths` 写相对路径 `./src/*`。
- 同一个包里的两个 tsconfig 必须继承不同的共享配置（如 `react-app.json` 与 `node.json`），否则写同一个 tsbuildinfo、互相覆盖；新增共享 tsconfig 时给它一个不重名的 `tsBuildInfoFile`
- 指向其他目录的 tsconfig（如 `packages/eslint-config/test/fixtures/tsconfig.json`）会在那个目录下生成 `node_modules/.cache/`，同样被 gitignore
- typescript-eslint 支持 TS 7 后，需要重新评估版本固定。
