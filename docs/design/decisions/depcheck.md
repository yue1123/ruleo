# 依赖检查：dependency-cruiser，规则在 `@ruleo/depcruise-config`

- 状态：已采纳
- 日期：2026-11-15（2026-12-07 修订：Vue 页面目录按约定式路由组织）

## 背景

[应用分层](./layering)的依赖方向原先由 `playground/react/.dependency-cruiser.cjs` 检查。这套规则在每个项目里都一样，应当沉淀成共享包，像 `@ruleo/eslint-config` 一样被各项目安装。

抽包之前要先回答：分层检查要不要并进 ESLint（`eslint-plugin-boundaries` 管分层、`import-x/no-cycle` 管循环），少维护一个工具？

## 决策

- 继续用 dependency-cruiser，规则放在 `configs/depcruise-config`，使用方写 `.dependency-cruiser.ts`：`export default defineConfig({ framework: 'vue' })`
- 包名 `@ruleo/depcruise-config`：和 `@ruleo/eslint-config` 一样按工具命名（`depcruise` 是 dependency-cruiser 的命令名，比全名短）；脚本仍叫 `depcheck`，按用途命名。不叫 `depcheck`：npm 上的 depcheck 是另一个查未使用依赖的工具，容易混淆
- 每个框架一套预设，一个预设全开，个别规则用同名规则覆盖：
  - **Vue 预设**（为主）：分层（`views` / `pages`、`composables` / `hooks` 都识别，Pinia store 可以调用 api）+ 循环依赖 + 依赖卫生（引用的包要声明、路径能解析、业务代码不引用 devDependencies 和测试文件、从 `main.ts` 引用不到的文件只警告）+ Vue 特有约束（页面之间不互相引用、`.vue` 只在 UI 层、请求库只在 api 层）
  - **React 预设**（2026-11-15 补齐，`playground/react` 使用）：按社区惯例，面向 Vite + React Router + TanStack Query + zustand 的单页应用。分层同原来的 `playground/react`，目录另认 `services/`（api 层）、`store/`（stores 层）、`lib/`（utils 层，shadcn/ui 的惯例）；zustand store 仍不能调用 api（与[状态管理](./state)的决策一致）；加上同样的依赖卫生，以及页面之间不互相引用、请求库只在 api 层、api / stores / types / utils 不碰 JSX 文件。hooks 允许是 `.tsx`：社区常把 Context、Provider 和对应的 hook 写在一起
- 「页面之间不互相引用」按 `views/` 下的第一级名字分组：同一业务目录（如 `views/order/`）内的页面可以互相引用，只引用类型不受限制。业务目录覆盖了大部分合理的页面间引用，剩下的（页面当弹窗复用）应当抽成组件；真正的例外由使用方在配置里用 `pathNot` 放行，改配置会经过 `risky-paths` 确认
- **2026-12-07 修订（Vue 预设）**：模板采用约定式路由（vue-router 5 内置的文件路由，原 unplugin-vue-router，已并入 vue-router），页面目录下不在 `components/` 里的 `.vue` 都会生成路由。新增 `views-only-in-router`：页面文件只能被路由表引用，页面拆出来的组件放在页面旁边的 `components/` 里（插件用 `exclude` 排除它）；原来「同一业务目录里的页面可以互相引用」随之取消，页面引用页面一律报错，`views-not-to-other-views` 只管其他页面目录里的 `components/` 和 `.ts`。`no-unused-files` 把页面文件也当成入口，因为页面经虚拟模块加载，从 `main.ts` 找不到。考虑过「页面组件只能被所在目录和子目录使用」的就近规则，没有做：dependency-cruiser 只能把引用方路径里的分组原样拼进被引用方的正则，`[id]`、`(admin)` 这类目录名会被当成正则语法，而且最多只能用 `$1`～`$9`
- **2026-12-23 修订（放错目录的组件）**：`no-vue-in-logic-layers` / `no-jsx-in-logic-layers` 原来按引用关系匹配，新建 `stores/Dialog.vue` 还没人引用时只有 `no-unused-files` 警告、退出码 0，实测发现。改成只看文件放在哪：借用 dependency-cruiser 的 `numberOfDependentsLessThan`，引用方写成不可能匹配的路径，目录里的组件文件一律报。没有另加一条规则，关掉、加例外仍然只认一个名字；例外只能写 `exclude.to`
- 「孤儿文件」用「从入口 `main.ts` 引用不到」判断，而不是 dependency-cruiser 的 `orphan`（既没人引用、自己也不引用别人）：没用的组件本身会引用 `vue`，按 `orphan` 的定义抓不到
- 类型引用（`import type`）也受分层约束（`tsPreCompilationDeps: true`）；循环依赖只看运行时依赖
- 配置文件 `.dependency-cruiser.*` 归入 `@ruleo/eslint-config` 的 Node 文件（`GLOB_NODE`），允许默认导出

## 原因

在合成项目上用两种方案实现了**完全相同的功能**（8 组分层规则含各自的报错文字、循环依赖、别名、测试文件排除、各种引用写法），逐条核对两边的报错一致后再比较：

**功能**：只用 `import-x/no-restricted-paths` 做不到等价，它没有选项排除纯类型引用；换成 `eslint-plugin-boundaries`（`dependency: { kind: 'value' }`）加 `import-x/no-cycle` 才完全一致。oxlint 的 `import/no-cycle` 很快，但漏掉经动态 `import()` 形成的环，也没有按路径分区的分层规则。

**性能**（每项 3 次取中位数）：

| 文件数 | depcruise 单独跑 | 并进全量 ESLint 的增量 |
| ------ | ---------------- | ---------------------- |
| 404    | 1.0s             | +0.3s                  |
| 2004   | 2.7s             | +3.2s                  |
| 6004   | 7.7s             | +8.8s                  |

并进 ESLint 不省时间：开销在依赖解析和遍历依赖图，ESLint 已有的语法解析帮不上。`pnpm verify` 里 lint 和 depcheck 由 turbo 并行执行，并进去反而拉长了最慢的那个任务。单文件检查两边都在 1 秒内。

**复杂度**：ESLint 方案要多装两个插件、配两套 import 解析器（boundaries 用 `import/resolver`，import-x 用 `import-x/resolver-next`），而且有三处会**静默失效**的坑：`no-cycle` 不配 `import-x/extensions` / `parsers` 时读不了 `.ts`，一个环都查不出；被检查的文件路径在 `node_modules` 下时被当成外部模块跳过；`no-restricted-paths` 没法排除类型引用。dependency-cruiser 一份配置、一套解析。

**编辑器实时提示**是 ESLint 方案唯一的优势，但对 AI agent 意义不大：agent 一般看不到编辑器里的提示，靠的是 `pnpm verify`、hooks 和 CI 的报错。

## 代价与约束

- 多维护一个工具；depcheck 不在 pre-commit 里，要靠 `pnpm verify` 和 CI（以后可以在 `@ruleo/lefthook-config` 加一个只查受影响包的 depcheck job）
- 没有编辑器内的实时提示，也不能用 `eslint-disable` 临时绕过（这一点也是好处：放宽规则必须改配置，会被 `risky-paths` 拦下）
- Vue 项目依赖 dependency-cruiser 能找到 `@vue/compiler-sfc`，找不到时 `.vue` 里的依赖会被静默漏掉（`depcruise --info` 可以确认）
- dependency-cruiser 支持的 TypeScript 是 `<7`，Node 要求 `^22 || ^24 || >=26`
- 只有分层和循环两类规则。以后若需要孤儿文件、生产代码引用 devDependency、传递依赖这类要看整张依赖图的规则，dependency-cruiser 都能直接写，这也是保留它的原因之一
