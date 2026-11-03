# 状态管理：TanStack Query + zustand

- 状态：已采纳
- 日期：2026-11-04

## 背景

前端状态有两类，性质完全不同：

- **服务端数据**：来自接口，需要缓存、重新请求、失效、加载/错误状态；
- **客户端 UI 状态**：弹窗开关、侧栏折叠、当前选中项等，只存在于浏览器。

把两者放进同一个 store，就要自己实现缓存和同步，代码复杂且容易出错。

## 决策

- 服务端数据：在 `hooks/` 中用 TanStack Query 封装成 `useXxx`（如 `hooks/useUsers.ts`），请求函数来自 `api/`
- 客户端 UI 状态：放在 `stores/`，用 zustand（如 `stores/ui.ts`）
- 由 dependency-cruiser 规则保证 `stores/` 不能引用 `api/`、`hooks/`

## 原因

- **TanStack Query** 把缓存、去重、重试、失效这些通用问题解决掉，业务代码只描述"取什么数据"。
- **zustand** API 小，无需 Provider，适合少量的全局 UI 状态。
- 两类状态分开，职责一眼可见；`stores/` 不能依赖 `api/` 的规则从结构上杜绝了"把接口数据塞进 store"。

## 代价与约束

- 需要理解 Query 的 key 设计和失效策略。
- 如果某个客户端状态需要和服务端数据联动，应在 hooks 层组合，而不是在 store 里发请求。
