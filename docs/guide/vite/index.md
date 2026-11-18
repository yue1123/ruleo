# Vite

`@ruleo/vite-config` 是一套共享的 Vite 约定，做成两个 Vite 插件：

- `conventions()`：路径别名、带类型的环境变量、构建元数据，以及按需开启的旧浏览器兼容、预压缩、体积分析
- `testing()`：Vitest 的默认配置（jsdom、globals、测试文件位置、setup 文件）

项目的 `vite.config.ts` 仍然是原生写法，只是在 `plugins` 里多了两项：

```ts
// vite.config.ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [react(), conventions(), testing()],
})
```

## 它解决什么问题

每个 Vite 项目都会写一遍差不多的配置：别名、环境变量的类型、测试环境……各写各的，时间一长就各不相同：

- **别名写两遍**：tsconfig 的 `paths` 和 `vite.config.ts` 的 `resolve.alias` 各写一份，改了一处忘了另一处，类型检查和打包解析到不同的文件
- **环境变量全是字符串**：`.env` 里写 `VITE_ENABLE_MOCK=false`，代码里拿到的是字符串 `"false"`，`if (import.meta.env.VITE_ENABLE_MOCK)` 永远成立；`ImportMetaEnv` 的类型也要手写，经常和 `.env` 对不上
- **线上跑的是哪个版本说不清**：排查问题时第一件事是确认版本，却没有地方能看到
- **测试配置各不相同**：有的项目用 jsdom，有的用 happy-dom；有的开了 globals，有的没开

`conventions()` 和 `testing()` 把这些做成统一的默认值。新项目接入后直接可用；某个项目确实需要不同的做法时，在 `vite.config.ts` 里写原生字段覆盖即可。

## 两条原则

**只补缺省值，不覆盖你写的配置。** 插件只填你没写过的字段。比如你在 `vite.config.ts` 里写了 `test: { environment: 'node' }`，`testing()` 就不会再把它改成 jsdom。要改什么，直接写原生的 Vite / Vitest 配置，不需要学一套新的选项。

**违反约定直接报错，报错第一行写明怎么改。** 比如别名在两处都写了、同一个插件加了两次、选项名写错，构建会直接失败，而不是悄悄按某一边执行。人和 AI agent 都可以照着报错修改，见 [处理报错](./fixing)。

为什么做成插件而不是包装 `defineConfig`、为什么没有内置更多功能，见 [架构决策：Vite 共享配置](/design/decisions/vite-config)。

## 一次构建的经过

```mermaid
flowchart LR
  config([vite.config.ts]) --> fill[config 钩子<br/>只补你没写的字段] --> resolved[Vite 合并出<br/>最终配置] --> check[configResolved<br/>检查是否违反约定] --> build[dev / build / test]
  class check ghHit
```

两个插件只在 Vite 读取配置时工作：先补上缺省值，再检查最终配置有没有违反约定。之后的 dev、build、测试都是 Vite 和 Vitest 自己在跑，插件不改变它们的行为。

## 按你要做的事阅读

**在已接入的项目里写代码**：读 [约定详解](/reference/vite/conventions)，了解环境变量、别名、`__APP_METADATA__` 怎么用。构建或测试报错时看 [处理报错](./fixing)。

**把它接入一个项目**：按 [接入项目](./setup) 做完，测试相关的默认值见 [测试配置](/reference/vite/testing)。

**修改这个包本身**：读 [维护本包](/contributing/vite)。

遇到奇怪的情况，先看 [常见问题](./faq)。
