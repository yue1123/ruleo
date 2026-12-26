# TypeScript 配置

- 状态：已采纳
- 日期：2026-11-04（2026-11-08 修订：开启 `incremental`；2026-11-18 修订：包名改为 `@ruleo/ts-config`，新增 Vue 配置；2026-12-25 修订：`target`、`lib` 升到 ES2023）

## 背景

类型系统是给人和 AI 的第一道反馈。配置越严格，越多问题能在写代码时被发现，而不是在运行时。同时项目里的配置文件、脚本也希望享受类型检查。

## 决策

- 共享配置是 `@ruleo/ts-config` 包（`configs/ts-config/`）：`base.json`、`node.json`、`react-app.json`、`react-library.json`、`vue-app.json`、`vue-library.json`
  - `base.json` 不偏向任何框架，`jsx` 由各框架的配置设置：React 是 `react-jsx`，Vue 是 `preserve` + `jsxImportSource: "vue"`
  - `*-app.json` 带 `vite/client`、`vitest/globals` 类型，`*-library.json` 只带 `vitest/globals`
  - Vue 项目的类型检查用 `vue-tsc` 代替 `tsc`，`.vue` 文件不需要写 `declare module` shim
- 开启 `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`isolatedModules`、`moduleDetection: "force"`
- 所有配置和脚本都用 TS 写（`eslint.config.ts`、`vite.config.ts`、`configs/eslint-config/**/*.ts`）
- 代码在浏览器里运行的包（两个 playground、文档站、`frame`）有两个 tsconfig：`tsconfig.json` 管 `src/`（浏览器，无 Node 类型），`tsconfig.node.json` 管配置文件（Node）；只在 Node 里运行的包只有一个 `tsconfig.json`
- `configs/eslint-config` 在仓库内不构建，由 Node 原生类型擦除直接运行（`erasableSyntaxOnly` + `allowImportingTsExtensions`）；发布到 npm 时用 tsdown 构建，产物通过 `publishConfig.exports` 替换源码入口（2026-11-12 修订）
- TypeScript 固定为 `~6.0`
- 开启 `incremental`：`base.json` 的 `tsBuildInfoFile` 是 `${configDir}/node_modules/.cache/tsc/tsconfig.tsbuildinfo`，其他预设各用自己的文件名（`tsconfig.node.tsbuildinfo`、`tsconfig.vue-app.tsbuildinfo` 等）

## 原因

- **包名 `@ruleo/ts-config`**：与其他共享包的 `@ruleo/xxx-config` 命名一致。
- **Vue 配置自己写，不继承 `@vue/tsconfig`**：create-vue 生成的 `tsconfig.app.json` 继承 `@vue/tsconfig/tsconfig.dom.json`，但其中 Vue 必需的只有 `jsx: "preserve"` 和 `jsxImportSource: "vue"`，其余是通用选项，而且多数在 TS 6 里已是默认值（`libReplacement: false`、`esModuleInterop`、`forceConsistentCasingInFileNames`；`noImplicitThis` 包含在 `strict` 里）。继承它会让同一个选项由两份配置共同决定、生效与否取决于 `extends` 的顺序，所以只继承我们自己的 `base.json`，与 React 配置写法对称。从中吸收了 `moduleDetection: "force"`：没有 import / export 的文件也按模块处理，避免 `Cannot redeclare block-scoped variable` 这类跨文件冲突。`target` 与 `lib` 一致
- **`target`、`lib` 用 ES2023**：lint 要求用 `toSorted()`、`toReversed()` 代替会改动原数组的 `sort()`、`reverse()`，原先的 ES2022 里没有它们，两项检查互相矛盾，怎么写都过不去。ES2023 的 API 从 Chrome 110 起支持，在 [浏览器档位](./browser-tiers) 现代档的范围内。ES2024 以上的（`Object.groupBy`、`Promise.withResolvers`、`Set` 的交并差、`Iterator` 的方法）要 Chrome 117 到 122，超出范围，所以反过来关掉了 lint 里要求用它们的规则。以后升级 `lib` 时，两边一起改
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
- **共享预设不预置 `paths`**，`@/*` 由各项目自己写：预置只能写 `${configDir}/src/*`（相对路径会按共享包自己的目录解析），而 dependency-cruiser 读别名用的 `tsconfig-paths`（最新的 4.2.0 发布于 2023 年，早于 TS 5.5）不认 `${configDir}`，depcheck 会把所有 `@/` 引用报成解析不到。上游支持后可以重新评估
- 同一个包里的两个 tsconfig 必须继承不同的共享配置（如 `react-app.json` 与 `node.json`），否则写同一个 tsbuildinfo、互相覆盖；新增共享 tsconfig 时给它一个不重名的 `tsBuildInfoFile`
- 指向其他目录的 tsconfig（如 `configs/eslint-config/test/fixtures/tsconfig.json`）会在那个目录下生成 `node_modules/.cache/`，同样被 gitignore
- typescript-eslint 支持 TS 7 后，需要重新评估版本固定。
- `vue-app.json` 的 `types` 要求项目装了 `vite`、`vitest`；只用 VitePress 的项目（如本仓库的文档站）在 pnpm 下找不到 `vite/client`，要把 `types` 覆盖为 `["vitepress/client"]`。

## 修订：应用的 tsconfig.json 只做入口（2026-12-26） {#revision-references}

原来 `tsconfig.json` 管 `src/`，`tsconfig.node.json` 管配置文件，两份互不相干。命令行分别用 `-p` 检查，都能通过；编辑器却只认 `tsconfig.json`，`playwright.config.ts`、`knip.config.ts`、`e2e/` 不在它的 `include` 里，被当成不属于任何项目，报「找不到名称 process」。TypeScript 6 的 `types` 默认是空的，这个问题才显出来。

模板改成三份：`tsconfig.json` 只写 `files: []` 和 `references`，`tsconfig.app.json` 管 `src/`，`tsconfig.node.json` 不变。直接在原来的 `tsconfig.json` 里加 `references` 不行：它自己有文件时，被引用的项目必须开 `composite`，而 `composite` 和 `noEmit` 不能一起用。

代价：依赖检查只读一份 tsconfig 里的 `paths`，要写 `tsConfig: 'tsconfig.app.json'`。本仓库的 playground 和文档站没有跟着改：它们的配置文件里没有用到 Node 的全局变量。
