# 维护 Vite 配置

本页写给修改 `packages/vite-config` 的人。

## 目录结构

```
packages/vite-config/
├── src/
│   ├── index.ts           # conventions()：按选项组合下面的插件
│   ├── vitest.ts          # testing()：Vitest 默认值，单独的入口
│   ├── options.ts         # 选项校验、每个选项默认开不开
│   ├── types.ts           # 对外的选项类型
│   ├── defaults.ts        # missingDefaults：只补用户没写的字段
│   ├── checks.ts          # 重复插件、重复 conventions() 的检查
│   ├── errors.ts          # ConventionsError
│   └── features/
│       ├── paths.ts       # 别名：打开 tsconfigPaths + 检查重复的 alias
│       ├── environment.ts # 环境变量：解析值 + 生成类型文件
│       ├── metadata.ts    # __APP_METADATA__
│       └── third-party.ts # legacy / compression / analyze 的动态加载
├── client.d.ts            # __APP_METADATA__ 的类型
└── test/                  # 在临时项目里真实运行 Vite / Vitest
```

## 几条设计约束

**只补缺省值。** `config` 钩子的返回值会被 Vite 深合并进配置，而且返回值里的标量会覆盖用户写的值。所以返回之前必须先看用户写了什么，只返回没写的字段。统一用 `missingDefaults(config, defaults)`，不要直接返回默认值。`test/user-wins.test.ts` 守着这一点。

**开关只来自选项。** 不读环境变量：读配置文件的人（和 AI agent）应当能从 `vite.config.ts` 看出哪些功能开着。临时开关由使用方写成 `analyze: process.env.ANALYZE === '1'`。

**报错第一行是完整的修改方法。** 用 `ConventionsError(summary, details)`，`summary` 写「哪里不对：怎么改」，补充说明放 `details`。编辑器弹窗和 CI 摘要往往只显示第一行。

**不改写第三方插件自己的行为。** 比如不要统一给它们加 `apply: 'build'`：plugin-legacy 的 `vite:legacy-config` 故意在 dev 时也运行，用来定义 `import.meta.env.LEGACY = false`。

## 新增一个选项

1. `src/options.ts` 的 `ENABLED_BY_DEFAULT` 加一项（它也是合法选项名的清单）；只接受开关的，加进 `BOOLEAN_ONLY`
2. `src/types.ts` 的 `ConventionsOptions` 加字段，JSDoc 写清作用和 `@default`
3. `src/index.ts` 里组合进来。第三方插件放 `dependencies`，经 `loadThirdParty` 动态 import，没开启时不加载
4. 测试：在 `test/features.test.ts` 加「默认 / 关闭 / 自定义」用例；有检查的，在对应测试里加「拦下」和「放行」用例
5. 文档：[约定详解](/reference/vite/conventions) 加一节，讲为什么、做了什么、怎么调整；新的报错加到 [处理报错](/guide/vite/fixing)

## 测试

```sh
pnpm --filter @ruleo/vite-config test
```

测试在系统临时目录里创建小项目，用真实的 Vite 解析配置、构建，用真实的 Vitest 跑测试，断言产物和生成的文件。不 mock Vite，因为要验证的正是「插件放进 Vite 后的实际效果」。

- `resolved.test.ts` 的快照记录每种开关组合在 serve / build 时有哪些插件。改了默认值或升级了插件，先看快照的 diff 确认合理，再运行 `pnpm --filter @ruleo/vite-config test -u` 更新
- `package.test.ts` 用 `pnpm pack` 打包，确认发布出去的 `dist/` 和源码行为一致

## 改环境变量的类型生成

`src/features/environment.ts` 里打印类型的逻辑最容易出问题，因为生成的文件会被提交，要经过使用方的各种检查：

- 生成的声明必须能直接通过 lint（比如不能有 `any`）和依赖检查（比如不能有 `/// <reference>`）
- 声明前有 `// prettier-ignore`，所以不需要模仿 Prettier 的格式，但要保证人读起来清楚

改完后，除了跑测试，还要在 `apps/web` 里放几个 `.env` 文件（包括 JSON 对象、混合数组、`.env.local`），运行 `pnpm build` 生成一次，再跑 `pnpm verify` 确认生成的文件能通过检查。检查完删掉这些文件。

## 一个容易踩的坑

`src/vitest.ts` 必须从 `vitest/config` 引入一个具体的类型（目前是 `ViteUserConfig`）。这个引入的另一个作用是带上 Vitest 对 Vite 配置类型的扩充（`test` 字段）。如果写成 `import type {} from 'vitest/config'`，`lint:fix` 会把它当成空引入删掉，`test` 字段的类型随之消失，而本包自己的类型检查发现不了，只有在使用方的类型检查里才会暴露。
