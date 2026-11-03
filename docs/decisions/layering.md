# 应用分层与依赖约束

- 状态：已采纳
- 日期：2026-11-04

## 背景

AI 写代码很快，但倾向于"哪里方便就从哪里引用"：组件里直接 `fetch`、hooks 里引用组件、store 里塞服务端数据。时间一长，代码结构会失去方向。我们需要一个**简单、众所周知、可机器检查**的结构。

## 决策

`apps/web/src` 采用传统分层，依赖只能从上往下：

```
router → pages → components → hooks → api / stores → types / utils
```

| 目录          | 职责                                                    |
| ------------- | ------------------------------------------------------- |
| `router/`     | 路由表                                                  |
| `pages/`      | 页面，组合 components + hooks                           |
| `components/` | 可复用业务组件，数据通过 props 传入，不直接调用 api     |
| `hooks/`      | 业务逻辑，服务端数据用 TanStack Query 封装              |
| `api/`        | 请求函数 + DTO → 领域模型转换，统一使用 `utils/http.ts` |
| `stores/`     | zustand，只放客户端 UI 状态                             |
| `types/`      | 领域模型类型                                            |
| `utils/`      | 纯函数                                                  |

依赖方向由 `apps/web/.dependency-cruiser.cjs` 强制检查（`pnpm depcheck`），同时禁止循环依赖。

## 原因

- **选传统分层而不是 feature-sliced 等方案**：分层是最常见的组织方式，人和 AI 都无需额外学习；项目当前规模下，按技术职责分层已经够用。
- **用工具强制**：口头约定在 code review 里很容易漏掉。dependency-cruiser 的每条规则都带有 `comment`，违规时报错信息直接告诉你"应该怎么改"，AI 可以根据报错自行修正。
- **api 层做 DTO → 领域模型转换**：后端字段变化只影响 api 层，上层只依赖 `types/` 中的领域模型。
- **一条完整的参考链路**：`types/user.ts → api/user.ts → hooks/useUsers.ts → components/UserCard.tsx → pages/UserListPage.tsx → router/index.tsx`。新增功能时照着抄，结构自然一致。

## 代价与约束

- 跨层的小功能也要拆到多个目录，文件数会多一些。
- 当某个业务域变得很大时，按技术分层会让相关代码分散，届时可以考虑在层内按业务域分子目录，或评估 feature-based 结构。
- 测试文件（`*.test.ts(x)`）不参与依赖检查。
