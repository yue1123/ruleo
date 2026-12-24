# 应用分层与依赖约束

- 状态：已采纳
- 日期：2026-11-04（2026-11-15 修订：规则移到共享包，增加 Vue 分层，类型引用也受约束；2026-12-25 修订：接口数据默认直接用后端字段，见[修订记录](#修订记录)）

## 背景

AI 写代码很快，但倾向于"哪里方便就从哪里引用"：组件里直接 `fetch`、hooks 里引用组件、store 里塞服务端数据。时间一长，代码结构会失去方向。我们需要一个**简单、众所周知、可机器检查**的结构。

## 决策

应用的 `src/` 采用传统分层，依赖只能从上往下。下面是 React（`playground/react`）的分层，Vue 的分层见[修订记录](#修订记录)：

```
router → pages → components → hooks → api / stores → types / utils
```

| 目录          | 职责                                                   |
| ------------- | ------------------------------------------------------ |
| `router/`     | 路由表                                                 |
| `pages/`      | 页面，组合 components + hooks                          |
| `components/` | 可复用业务组件，数据通过 props 传入，不直接调用 api    |
| `hooks/`      | 业务逻辑，服务端数据用 TanStack Query 封装             |
| `api/`        | 请求函数，需要时处理后端数据，统一使用 `utils/http.ts` |
| `stores/`     | zustand，只放客户端 UI 状态                            |
| `types/`      | 各层共用的类型，包括接口数据                           |
| `utils/`      | 纯函数                                                 |

依赖方向由共享包 `@ruleo/depcruise-config` 强制检查（`pnpm depcheck`，工具选型见[依赖检查](./depcheck)），同时禁止循环依赖。

## 原因

- **选传统分层而不是 feature-sliced 等方案**：分层是最常见的组织方式，人和 AI 都无需额外学习；项目当前规模下，按技术职责分层已经够用。
- **用工具强制**：口头约定在 code review 里很容易漏掉。dependency-cruiser 的每条规则都带有 `comment`，违规时报错信息直接告诉你"应该怎么改"，AI 可以根据报错自行修正。
- **接口数据默认直接用后端字段**（2026-12-25 修订，原先一律在 api 层转成领域模型）：类型写在 `types/`，要转换时只在 api 层做，见[修订记录](#修订记录)。

## 代价与约束

- 跨层的小功能也要拆到多个目录，文件数会多一些。
- 当某个业务域变得很大时，按技术分层会让相关代码分散，届时可以考虑在层内按业务域分子目录，或评估 feature-based 结构。
- 测试文件（`*.test.*`、`*.spec.*`、`__tests__/`）不参与依赖检查。

## 修订记录

### 2026-11-15：规则移到共享包，增加 Vue 分层

- 规则从 `playground/react/.dependency-cruiser.cjs` 移到 `configs/depcruise-config`，各项目用 `defineConfig({ framework })` 引用，`playground/react` 用 `framework: 'react'`
- 新增 Vue 分层（`framework: 'vue'`）：

  ```
  router → views → components → composables → stores → api → types / utils
  ```

  - `views/` 和 `pages/` 都算页面层，`composables/` 和 `hooks/` 都算逻辑层：兼容 create-vue 的叫法和从 React 迁过来的习惯
  - `stores/`（Pinia）可以调用 `api/`，原因见[状态管理](./state)的「Vue 项目」一节

- React 分层的目录另认社区常见的叫法：`services/` 算 api 层，`store/` 算 stores 层，`lib/` 算 utils 层

- **类型引用也受分层约束**：原配置看的是编译后的依赖，`import type` 编译后消失，类型越层查不出来，而本项目约定类型导入一律写 `import type`。现在开启 `tsPreCompilationDeps`。循环依赖仍只看运行时依赖，环上有纯类型引用时不报

### 2026-12-25：接口数据默认直接用后端字段

原先 api 层一律把 DTO 转成领域模型。实际生成的代码里，转换大多只是把 `price_cents` 改成 `priceCents`：多写一套类型和一个转换函数，前后端叫法还对不上。lint 又不许属性名用 `snake_case`，每个接口都要加 `eslint-disable`。改为：

- 接口数据的类型写在 `types/`，字段名和后端一致，各层直接用。不放在 `api/`：组件不能引用 `api/`，类型引用也算
- 只有两种情况在 `api/` 里转换：数据本身要处理（时间字符串转 `Date`、`0` / `1` 转布尔值、合并字段），或同一种数据来自多个接口、字段不一样。这时后端原样的类型叫 `XxxDto`，写在 `api/`，转换后的类型写在 `types/`
- `@typescript-eslint/naming-convention` 对属性名放行 `snake_case`，变量名、参数名仍然用小驼峰

代价：后端改字段名时，用到它的页面都要改，靠类型检查找出这些地方。后端经常改字段，或一个前端要接几套后端的项目，可以在自己的 `AGENTS.md` 里改回一律转换。
