# 维护 Vite 配置

本页写给修改 `configs/vite-config` 的人。

## 目录结构

```
configs/vite-config/
├── src/
│   ├── index.ts           # conventions()：按选项决定开哪些插件，把选项传进去
│   ├── options.ts         # 选项校验、每个选项默认开不开
│   ├── types.ts           # conventions() 的选项类型
│   ├── shared/            # 跨插件共用：ConventionsError、missingDefaults、生成文件的工具、第三方插件的加载
│   └── features/          # 每个插件一个目录，index.ts 是插件本体
│       ├── paths/         # 别名：打开 tsconfigPaths + 检查重复的 alias + .vue 的 include
│       ├── environment/   # 环境变量：解析值 + 生成类型文件 + Vitest 里替换
│       ├── metadata/      # __APP_METADATA__
│       ├── i18n-images/   # 多语言图片：扫描 + 生成 CSS / TS + dev 时监听
│       ├── chunk-reload/  # 旧 chunk 加载失败时刷新：往 index.html 注入内联脚本
│       ├── third-party/   # legacy / compression / analyze 的动态加载
│       ├── file-routes/   # 约定式路由：vue-router 的插件 + 默认值 + 路由名重名检查
│       ├── checks/        # 重复插件、重复 conventions() 的检查
│       └── testing/       # Vitest 默认值 + 跑测试时检查 setup 文件
├── client.d.ts            # __APP_METADATA__ 的类型
└── test/                  # 在临时项目里真实运行 Vite / Vitest
```

每个插件目录的约定：

- `index.ts` 是插件本体，只放生命周期 hooks（`config`、`configResolved`、`configureServer` …），hooks 里调用的逻辑拆到同目录的其他文件，按职责命名（如 `scan.ts`、`render.ts`）
- 插件自己的东西（子选项类型、默认值、校验）都放在自己目录里，不放进根目录的共用文件；外部只引用插件的 `index.ts`，传参数进去
- 只有真正跨插件共用的东西才放 `src/shared/`

## 几条设计约束

**只补缺省值。** `config` 钩子的返回值会被 Vite 深合并进配置，而且返回值里的标量会覆盖用户写的值。所以返回之前必须先看用户写了什么，只返回没写的字段。统一用 `missingDefaults(config, defaults)`，不要直接返回默认值。`test/user-wins.test.ts` 守着这一点。

**开关只来自选项。** 不读环境变量：读配置文件的人（和 AI agent）应当能从 `vite.config.ts` 看出哪些功能开着。临时开关由使用方写成 `analyze: process.env.ANALYZE === '1'`。

**报错第一行是完整的修改方法。** 用 `ConventionsError(summary, details)`，`summary` 写「哪里不对：怎么改」，补充说明放 `details`。编辑器弹窗和 CI 摘要往往只显示第一行。

**不改写第三方插件自己的行为。** 比如不要统一给它们加 `apply: 'build'`：plugin-legacy 的 `vite:legacy-config` 故意在 dev 时也运行，用来定义 `import.meta.env.LEGACY = false`。

## 新增一个选项

1. `src/options.ts` 的 `ENABLED_BY_DEFAULT` 加一项（它也是合法选项名的清单）；只接受开关的，加进 `BOOLEAN_ONLY`
2. 新建 `src/features/<插件>/index.ts`；有子选项的，类型和默认值写在这个目录里
3. `src/types.ts` 的 `ConventionsOptions` 加字段（引用插件导出的子选项类型），JSDoc 写清作用和 `@default`
4. `src/index.ts` 里组合进来。第三方插件放 `dependencies`，经 `src/shared/third-party.ts` 的 `loadThirdParty` 动态 import（只是转发选项的放 `features/third-party/`，有自己逻辑的单独一个目录，如 `features/file-routes/`），没开启时不加载
5. 测试：在 `test/features.test.ts` 加「默认 / 关闭 / 自定义」用例；有检查的，在对应测试里加「拦下」和「放行」用例
6. 文档：[约定详解](/reference/vite/conventions) 加一节，讲为什么、做了什么、怎么调整；新的报错加到 [处理报错](/guide/vite/fixing)

## 测试

```sh
pnpm --filter @ruleo/vite-config test
```

测试在系统临时目录里创建小项目，用真实的 Vite 解析配置、构建，用真实的 Vitest 跑测试，断言产物和生成的文件。不 mock Vite，因为要验证的正是「插件放进 Vite 后的实际效果」。

- `resolved.test.ts` 的快照记录每种开关组合在 serve / build 时有哪些插件。改了默认值或升级了插件，先看快照的 diff 确认合理，再运行 `pnpm --filter @ruleo/vite-config test -u` 更新
- `package.test.ts` 用 `pnpm pack` 打包，确认发布出去的 `dist/` 和源码行为一致

## 改环境变量的类型生成

`src/features/environment/declaration.ts` 里打印类型的逻辑最容易出问题，因为生成的文件会被提交，要经过使用方的各种检查：

- 生成的声明必须能直接通过 lint（比如不能有 `any`）和依赖检查（比如不能有 `/// <reference>`）
- 声明前有 `// prettier-ignore`，所以不需要模仿 Prettier 的格式，但要保证人读起来清楚
- 第二行的 `/* eslint 规则: "off" */` 关掉查属性名格式和注释里多余星号的两条规则：属性名和注释是照 `.env` 抄的。不要换成 `eslint-disable`：文件里没有可拦的报错时，禁用注释自己会被报成多余的。第一行必须还是原来那句说明，旧的生成文件靠它认

改完后，除了跑测试，还要在 `playground/react` 里放几个 `.env` 文件（包括 JSON 对象、混合数组、`.env.local`），运行 `pnpm build` 生成一次，再跑 `pnpm verify` 确认生成的文件能通过检查。检查完删掉这些文件。

Vitest 里的值由 `src/features/environment/vitest.ts` 自己替换：Vitest 把 `import.meta.env.*` 的 `define` 挪进 `process.env`（值变成字符串），还把代码里的 `import.meta.env` 改写成 `Object.assign(globalThis.__vitest_worker__?.metaEnv ?? import.meta.env)`。替换认的是这个改写后的形状，升级 Vitest 后 `features.test.ts` 里在临时项目真实运行 Vitest 的用例失败，多半是形状变了。

## 类型声明里不能有 Vitest

`vitest`、`jsdom` 是可选 peer，没装它们的项目也要能通过类型检查，所以打包出来的 `dist/index.d.mts` 里不能引用 `vitest`。使用方 `test` 字段的类型由他们自己在 `vite.config.ts` 第一行写 `/// <reference types="vitest/config" />`。`test/package.test.ts` 对产物跑 tsc，并检查类型声明里没有对 vitest 的引用。

几个容易踩的地方：

- `src/features/testing/index.ts` 从 `vitest/config` 引入了一个具体的类型（`ViteUserConfig`），本包自己的类型检查靠它带上 Vitest 对 Vite 类型的扩充（`test` 字段、`configureVitest` 钩子）。不能写成 `import type {} from 'vitest/config'`：`lint:fix` 会把空引入删掉。这条 import 进不了打包后的类型声明，因为导出的签名里用不到 Vitest 的类型；导出的类型里一旦用到（比如让某个选项的类型引用 `ViteUserConfig`），产物就依赖 vitest 了
- 不要在源码里写引用 vitest 的三斜线指令（包括带 `preserve="true"` 的）：会原样进入产物
- 注释里也不要写出三斜线指令的原文：tsdown 打包类型声明时会把这样的整段注释提到 `index.d.mts` 开头。要提到时写成「引用 `vitest/config` 的三斜线指令」
