# 依赖检查

`@ruleo/depcruise-config` 是一套共享的依赖检查规则，基于 [dependency-cruiser](https://github.com/sverweij/dependency-cruiser)。项目里写一行 `defineConfig(...)`，就能检查代码之间的引用关系是否符合约定：

```ts
// .dependency-cruiser.ts
import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({ framework: 'vue' })
```

## 它检查什么

lint 看的是一个文件内部写得对不对，依赖检查看的是**文件之间谁引用了谁**。主要有三类：

- **分层方向**：代码按职责分在 `views/`、`components/`、`composables/`、`api/` 等目录里，依赖只能从上往下。比如组件不能直接调用 `api/`，`utils/` 不能引用组件
- **循环依赖**：A 引用 B、B 又引用 A，这类环一旦出现就很难拆开
- **依赖卫生**：用到的包必须在 package.json 里声明、业务代码不能引用 devDependencies 和测试文件、从入口引用不到的文件多半是死代码

每条规则报错时都会写明「应该怎么改」，人和 AI agent 都可以照着报错修改。

## 为什么要把分层写成规则

分层约定如果只写在文档里，就要靠人和 AI agent 自觉遵守。AI 写代码很快，但倾向于「哪里方便就从哪里引用」：组件里直接发请求、页面之间互相 import、逻辑层引用组件。时间一长，目录还在，分层却已经名存实亡。

写成规则以后，`pnpm verify` 和 CI 会把越界的引用拦下来，约定才算真正生效。规则做成 npm 包，是为了让各个项目用同一套，而不是每个项目各写一份、越改越不一样。

为什么用 dependency-cruiser，而不是把分层规则写进 ESLint，见 [架构决策：依赖检查](/design/decisions/depcheck)。

## 一次检查的经过

```mermaid
flowchart LR
  run([pnpm depcheck]) --> parse[解析 src 下的文件<br/>包括 .vue 和 import type] --> deps[得到整个项目的<br/>依赖图] --> check[逐条检查规则] --> out[按规则报错<br/>写明怎么改]
  class check ghHit
```

dependency-cruiser 一次读完整个 `src/`，按 tsconfig 解析路径别名，得到完整的依赖图，再拿每条规则去比对。所以它能查出 lint 查不了的问题，比如循环依赖、从入口引用不到的文件。

依赖检查不在编辑器里实时运行，也不在提交时运行。它在 `pnpm depcheck`、`pnpm verify` 和 CI 里运行，详见 [处理报错](./fixing)。

## 预设

每个框架一套预设，用 `framework` 选择：

| 预设    | 内容                                                        | 说明                                                     |
| ------- | ----------------------------------------------------------- | -------------------------------------------------------- |
| `vue`   | 分层 + 循环依赖 + 依赖卫生 + Vue 特有的约束，共 18 条规则   | 见 [Vue 预设](/reference/depcheck/vue)                   |
| `react` | 分层 + 循环依赖 + 依赖卫生 + React 特有的约束，共 18 条规则 | 面向单页应用，见 [React 预设](/reference/depcheck/react) |

两个预设共有的循环依赖和依赖卫生规则，见 [通用规则](/reference/depcheck/common)。

## 按你要做的事阅读

**在已接入的项目里写代码**：读 [处理报错](./fixing)。碰到看不懂的规则，到 [Vue 预设](/reference/depcheck/vue)、[React 预设](/reference/depcheck/react) 或 [通用规则](/reference/depcheck/common) 里查它为什么这样要求、该怎么改。

**把它接入一个项目**：按 [接入项目](./setup) 做完，再按需读 [定制规则](./customize)。

**修改这个包本身**：读 [维护本包](/contributing/depcheck)。

遇到奇怪的情况，先看 [常见问题](./faq)。
