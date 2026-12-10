# 未使用代码检查：Knip，在仓库根目录跑一次

- 状态：已采纳
- 日期：2026-12-08

## 背景

[依赖检查](./depcheck)（dependency-cruiser）管依赖的方向和循环，外加几条依赖卫生规则。它回答的是「这条引用该不该存在」，回答不了「这个东西还有没有人用」：

- 导出了却没人引用的函数、常量、类型
- `package.json` 里声明了却没人用的依赖
- 库包、测试、脚本里没人引用的文件（dependency-cruiser 的 `no-unused-files` 只看应用 `src/` 下从 `main.ts` 引用不到的文件，而且只是警告）

AI agent 改代码时常留下这些：重构后旧函数还导出着，换了实现后旧依赖还在 `package.json` 里。它们不报错，类型检查、lint、测试都能通过，只会越积越多。ESLint 的 `no-unused-vars` 只看单个文件，导出的东西它不管。

## 决策

用 [Knip](https://knip.dev) 补上这一块：

- **本仓库在根目录跑一次**：根目录的 `knip.config.ts` 覆盖所有工作区（Knip 按 `pnpm-workspace.yaml` 识别各包），根脚本 `knip`，turbo 根任务 `//#knip`（不缓存）接进 `pnpm verify`
- **不进 pre-commit**，只在 `pnpm verify` 和 CI 里跑
- **模板新增 `knip` 层**：带 knip 依赖、`knip` 脚本和适配 Vue 应用的配置，`vue-app` 用它，模板的 `verify` 里加 `pnpm knip`
- **暂不做共享配置包**
- **配置算关键路径**：往配置里加忽略就能让没人用的代码通过，和改 lint 配置一样，`knip.config.*` 等加进 `@ruleo/lefthook-config` 的 `risky-paths`，agent 提交时要用户确认
- 配置的写法：
  - 各包用到的工具（Vite、Vitest、VitePress、ESLint、tsdown 等）由 Knip 的插件按依赖自动识别，配置里只写插件识别不到的入口和忽略项，每一条都写注释说明原因
  - 要发布的包，`package.json` 的 `exports` / `bin` 指向的文件就是入口，入口的导出算公开 API，不报未使用（不开 `includeEntryExports`）
  - 只在同一文件里用到的导出：去掉 `export`，而不是开 `ignoreExportsUsedInFile`。不导出之后，以后它在文件里也没人用了，ESLint 的 `no-unused-vars` 能接着报出来
  - 文档站的 Markdown 页面在 `<script setup>` 里引用组件和数据加载器，配置里写了一个 `.md` 的编译器，只把这部分（去掉代码块里的示例后）交给 Knip

### 和 dependency-cruiser 的分工

|                                                 | dependency-cruiser   | Knip                                 |
| ----------------------------------------------- | -------------------- | ------------------------------------ |
| 分层方向、页面之间不互相引用、请求库只在 api 层 | 管                   | —                                    |
| 循环依赖                                        | 管                   | —                                    |
| 业务代码引用 devDependencies、引用测试文件      | 管                   | —                                    |
| 引用的路径解析不到                              | 管                   | 也会报（unresolved）                 |
| 没人引用的文件                                  | 应用 `src/` 下，警告 | 整个包，包括测试、配置、脚本，报错   |
| 没人用的导出和类型                              | —                    | 管                                   |
| 声明了没人用的依赖、用了没声明的依赖和命令      | 只查用了没声明的包   | 管（含 `package.json` 脚本里的命令） |

两者都要看整张依赖图，但关心的问题不同：dependency-cruiser 的规则写的是「谁不能引用谁」，Knip 内置的判断是「谁没被用到」，不需要也不能写分层规则。重叠的部分（解析不到的路径、没人引用的文件）两边都报，不去掉哪一边：dependency-cruiser 的报错带着分层的修改说明，Knip 覆盖到应用以外的包。

## 原因

**为什么在根目录跑一次，而不是每个包各跑各的**：一个包的导出有没有人用，要看其他包有没有引用它。Knip 的 monorepo 模式一次读入所有工作区，跨包引用也算「用到」；每个包单独跑时，只被别的包用到的导出都会被误报。一份配置也比每个包一份好维护。整个仓库跑一次约 1 秒，不需要拆开并行。

代价是 turbo 缓存不了它：根任务的输入只算根目录自己的文件，各包的源码改了不会让缓存失效，所以 `//#knip` 设为 `cache: false`，每次 `pnpm verify` 都跑。

**为什么不进 pre-commit**：未使用是整个项目的性质，只看暂存的文件判断不了。比如提交里删掉了 `a.ts` 对 `b.ts` 某个导出的最后一处引用，`b.ts` 没有暂存，按暂存文件检查发现不了它变成了没人用；反过来，新写的导出在下一次提交里才会被用到，按单次提交检查又会误报。提交时的检查要几秒内完成、只看增量（见 [Git hooks](./git-hooks)），Knip 放在 `pnpm verify` 和 CI 里。

**为什么暂不做共享配置包**：本仓库是多包的 monorepo，模板生成的是单包 Vue 应用，两边要手写的配置几乎没有交集；Knip 的插件按依赖自动识别各种工具，真正要手写的只有几行入口和忽略项。为这几行抽一个包，要多一层间接、多发布一个包，使用方的配置也不会因此变短。等出现多个模板或多个项目重复同样的配置时再抽，做法和 `@ruleo/eslint-config` 一样。

## 代价与约束

- Knip 读不到插件在运行时补的配置和非 `import` 形式的引用，要在配置里手写，目前有这几类：`@ruleo/vite-config` 的 `conventions()`（`testing` 选项）默认加载的 `src/test-setup.ts`；lefthook 用 `extends` 引用的共享 hooks 里调用的命令；测试里按包名找可执行文件的工具（turbo）。新增这类写法时，Knip 会报未使用，按实际情况补入口或忽略并写原因
- 反过来，有两种写法 Knip 会误当成依赖，本仓库是改写法绕开的，没有加忽略：`new URL('../node_modules/.bin/tsc', import.meta.url)` 会被当成引用了名为 `tsc` 的包（改成 `path.join(包目录, 'node_modules/.bin/tsc')`）；注释里写出的引用类型的三斜线指令原文会被当成依赖（注释里不写原文）；`import.meta.resolve` 的参数不是字面量时看不出引用了哪个包（`@ruleo/stylelint-config` 的 `src/modules.ts` 每处直接写包名，不包一层函数）
- `@ruleo/eslint-config` 的 `exports` 里 `./rule-catalog`、`./rule-examples` 指向只给文档站用的测试文件，Knip 把它们当公开 API，不报其中没人用的导出；改了这两个文件后，临时对这个工作区开 `includeEntryExports` 跑一次（做法写在配置注释里）
- 配置必须是 `knip.config.ts`（`.md` 编译器是函数，JSON 配置写不了）。仓库根目录没有 tsconfig 和 ESLint 配置，这个文件只经过 oxlint 和 Prettier 检查
- 生成的文件（`environment.d.ts`、`i18n-images.ts`、`route-map.d.ts`、`src/generated/` 等）现在都有人引用、不会被报告，配置里没有忽略它们；哪天被报告了再加，不要改生成逻辑去迁就检查
- 升级 Knip 可能改变插件的识别结果，升级后先单独跑一次 `pnpm knip` 看有没有新报告
