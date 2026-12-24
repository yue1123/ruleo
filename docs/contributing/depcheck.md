# 维护依赖检查配置

这篇面向要修改 `@ruleo/depcruise-config` 本身的人。只是在项目里使用的话，不需要读这篇。

## 在源码仓库里开发 {#dev}

本包在 ruleo 仓库的 `configs/depcruise-config/` 下开发。仓库里的 `playground/react` 和使用方一样通过 `defineConfig` 引用它，区别只是包来自 workspace 链接而不是 npm：改了规则，`playground/react` 下一次 depcheck 就会用上。

和其他共享包一样，本包在仓库里**不构建**，由 Node 原生的类型擦除直接运行，写代码时的语法限制见 [在仓库里开发：在仓库里不构建](/contributing/#no-build)。

常用命令（在仓库根目录执行）：

```sh
pnpm --filter @ruleo/depcruise-config test        # 跑本包的测试
pnpm --filter @ruleo/depcruise-config typecheck   # 类型检查，包括规则名的类型测试
pnpm --filter @ruleo/depcruise-config lint
pnpm verify                                       # 改完必跑：所有包的 typecheck、lint、depcheck、test
```

## 目录结构 {#structure}

```
configs/depcruise-config/
├── src/
│   ├── index.ts            入口：defineConfig、ruleNames、describeConfig
│   ├── types.ts            公共类型
│   ├── describe.ts         describeConfig：把配置讲成分层表和目录约定
│   ├── conventions.ts      两个预设都有的目录约定（入口、mock、测试文件），和只差参数的两条（查询库、请求库）
│   ├── rule-names.ts       从预设推导规则名的类型（只有类型）
│   ├── rule-settings.ts    rules 选项：按规则名关闭或改级别
│   ├── options.ts          dependency-cruiser 的解析选项，与框架无关
│   ├── patterns.ts         各处共用的路径正则：测试文件、类型声明、虚拟模块
│   ├── frameworks/         每个框架一套预设
│   │   ├── vue.ts          分层 + Vue 特有的规则 + 选用哪些通用规则
│   │   ├── react.ts
│   │   └── index.ts        登记所有框架
│   └── rules/              与框架无关的规则，以及可以按参数复用的规则
│       ├── define.ts       defineRules：定义规则时保留规则名的字面量类型
│       ├── layers.ts       把分层定义转成规则
│       ├── circular.ts     循环依赖
│       ├── hygiene.ts      依赖卫生
│       ├── mocks.ts        接口 mock（src/mocks/）和业务代码互不越界
│       ├── pages.ts        页面文件只在路由表里、页面之间不互相引用（传入页面目录和报错文字）
│       ├── logic.ts        组件文件不进逻辑层（传入逻辑层和组件的扩展名）
│       ├── query.ts        查询库只在逻辑层（传入逻辑层和包名）
│       └── http-client.ts  请求库只在 api 层（传入 api 层和允许的封装文件）；写了 httpPackage 时请求库只在请求包里、请求包只在 api 层
└── test/                   都会真实运行 depcruise，见下文
```

分工的原则：**和某个框架有关的，放 `frameworks/`；和框架无关的，放 `rules/`**。两个框架都有、只是目录名和报错文字不同的规则（`pages.ts`、`logic.ts`、`query.ts`、`http-client.ts`），写成 `rules/` 下的构造函数，由各预设传入自己的参数。每个预设在自己的文件里组合「分层 + 通用规则 + 特有规则」。

## 修改分层 {#layers}

分层定义在 `frameworks/<框架>.ts` 的 `layers` 和 `rules` 里，不需要动 `rules/layers.ts`：

```ts
layers: [
  // 一层可以有多个目录名；description 是这一层放什么
  { name: 'views', directories: ['views', 'pages'], description: '页面，组合组件和逻辑' },
  // ...
],
rules: [
  {
    from: 'components',
    to: ['api'],
    comment: 'components 不能直接调用 api。请在 composables/ 中封装成 useXxx……',
  },
],
```

`rules/layers.ts` 会把每一条转成名为 `components-not-to-api` 的规则。

改了分层，要同时改 `test/layers.test.ts` 里的 `EXPECTATIONS`：那是一份**独立手写**的期望依赖表，测试会为每一对目录各写一个引用，检查报出来的违规恰好是表里禁止的那些。不从源码推导期望值，是因为那样规则写错了测试也发现不了。

`test/describe.test.ts` 的 `TABLES` 是同一张表的另一份：它守着 [`describeConfig`](/reference/depcheck/common#describe) 讲出来的分层和规则实际拦的一致，改分层时一起改。

## describeConfig 用到的数据 {#describe}

`describeConfig` 把配置讲成数据，`pnpm ruleo info` 靠它拿分层表。它读预设里的三样东西，改预设时一起维护：

| 数据       | 写在哪                                                      | 要和什么保持一致                                                               |
| ---------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 层的说明   | `layers` 里每一层的 `description`                           | 预设页分层表的「放什么」一列（两份都是手写的，`documentation.test.ts` 会比较） |
| 可以引用谁 | 从 `rules` 算：没有被生效的分层规则禁止的层                 | 不用单独维护                                                                   |
| 目录约定   | 预设的 `conventions`，两个预设都有的在 `src/conventions.ts` | 每条的 `rules` 写检查它的规则名；改了规则管的路径，这里的 `paths` 跟着改       |

- 约定是把几条规则合起来讲成一句话，路径是给人看的写法（`src/mocks/`），不是规则里的正则
- `defineConfig` 用到的选项和预设原样的规则记在全局的 WeakMap 里（`src/describe.ts` 开头写了为什么不是模块里的变量），所以只认 `defineConfig` 的返回值本身。哪条规则关了、改过、是另加的，不另外记：`describeConfig` 拿配置里现在的规则和预设原样的比出来
- 新增一条有目录含义的规则（某个目录只能放什么、只能被谁引用）时，在 `conventions` 里加一条或并进已有的一条；`test/describe.test.ts` 会检查写的规则名都存在

## 新增一条规则 {#add-rule}

1. **决定放在哪里**：只和某个框架有关的，写在 `frameworks/<框架>.ts`；通用的，写在 `rules/` 下（现有文件放不下就新建一个），再到需要它的预设里引入
2. **用 `defineRules` 定义**：

   ```ts
   return defineRules([
     {
       name: 'no-xxx',
       severity: 'error',
       comment: '为什么不行，以及应该怎么改。',
       from: { ... },
       to: { ... },
     },
   ])
   ```

   `defineRules` 原样返回规则，作用是保留 `name` 的字面量类型。直接写 `IForbiddenRuleType[]` 的话，规则名会退化成 `string`，使用方在 `rules` 里就没有补全了。同理，预设要保持 `as const satisfies FrameworkPreset` 的写法

3. **写好 `comment`**：它就是报错时显示的说明，人和 AI 都会照着它改代码。写清楚为什么不行、有几种改法，而不是只说「不允许」。没写时 `define-config.test.ts` 会失败
4. **规则要写了某个选项才有时**（像 `httpPackage` 的 `http-package-only-in-api`）：没写选项时构造函数返回空数组，不生成规则，但规则名照样要存在，使用方没写选项时在 `rules` 里调整它才不会报「不存在的规则」。做法是让 `src/index.ts` 的 `ruleNames()` 打开这个选项（它给 `builtInRules` 传了 `'packages/http'`），`defineConfig` 用 `ruleNames()` 的结果校验规则名。规则名的类型从构造函数的返回类型推导，本来就带着这个名字；`ruleNames()` 漏了它，`rule-names.test.ts` 会失败
5. **加测试**：至少一个「该报」和一个「不该报」的用例。规则里的每个例外（`pathNot`、`dependencyTypesNot` 等）都要有一个用例覆盖：去掉这个例外，测试应当失败
6. **更新规则名清单**：`test/rule-names.test.ts` 里也有一份独立手写的规则名清单，加上新规则的名字
7. **更新文档**：在 [Vue 预设](/reference/depcheck/vue)、[React 预设](/reference/depcheck/react) 或 [通用规则](/reference/depcheck/common) 里写清楚这条规则管什么、为什么、怎么改；预设页开头的「共 N 条」、分组表的规则数和 README 预设表的条数跟着改（`documentation.test.ts` 会和 `ruleNames()` 比）

## 测试 {#tests}

测试全部真实运行 depcruise 命令行：每个用例在系统临时目录里建一个小项目（源码、tsconfig、生成的配置，需要时还有 `package.json` 和 `node_modules` 里的假包），运行检查，比较报出的违规，最后删掉临时目录。公共的部分在 `test/helpers.ts`。

| 文件                       | 检查什么                                                                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `layers.test.ts`           | 分层矩阵：每对目录之间的引用，报出的恰好是期望表禁止的                                                                       |
| `dependency-kinds.test.ts` | 各种引用写法（`import type`、`export from`、动态 import、`.vue`）都能查到；测试文件不检查                                    |
| `circular.test.ts`         | 循环依赖；含类型引用的环不报                                                                                                 |
| `hygiene.test.ts`          | 依赖卫生的五条规则                                                                                                           |
| `mocks.test.ts`            | 接口 mock 的四条规则                                                                                                         |
| `vue-rules.test.ts`        | Vue 特有的规则                                                                                                               |
| `react-rules.test.ts`      | React 特有的规则                                                                                                             |
| `define-config.test.ts`    | 各个选项：`rules`（含对象写法和 `exclude`）、`forbidden`、`options`、`tsConfig`、`httpPackage`；每条内置规则都写了 `comment` |
| `rule-names.test.ts`       | 规则名的类型和运行时都与清单一致；写错时报类型错误                                                                           |
| `describe.test.ts`         | `describeConfig`：分层表与手写的期望一致，按生效的配置给（源码目录、关掉和替换的规则）                                       |
| `documentation.test.ts`    | 预设页和 README 写的规则条数、预设页分层表的「放什么」一列与预设一致                                                         |
| `package.test.ts`          | 打包后的产物能直接 import，结果与源码一致                                                                                    |

不用内存文件系统（比如 Vitest 文档里的 memfs），是因为 dependency-cruiser 在子进程里运行，背后读文件的 TypeScript 编译器、`@vue/compiler-sfc` 都拦不住；而且只有真实的文件系统，测试才能覆盖使用方实际走的那条路径。

### 写完规则后反过来验证一次 {#mutation}

测试全过，不代表测试真的测到了规则。改完规则后，建议故意把它改坏一次（比如删掉一个 `pathNot` 例外），看对应的测试是否失败。不失败，说明缺用例。

`rule-names.test.ts` 里的类型断言（`expectTypeOf`、`@ts-expect-error`）由 `typecheck` 检查，不是 `test`：改坏类型推导时，失败的是 typecheck。

## 发布 {#publish}

```sh
pnpm --filter @ruleo/depcruise-config publish
```

必须用 `pnpm publish`，`prepack` 会自动构建，原因见 [在仓库里开发：发布](/contributing/#publish)。

`test/package.test.ts` 会实际打包一次，解压后直接 import 构建产物，确认 `defineConfig` 和 `describeConfig` 的结果和源码一致。本包运行时没有依赖（dependency-cruiser 只用到类型），所以这个测试不需要联网安装。
