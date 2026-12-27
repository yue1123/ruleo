# @ruleo/depcruise-config

共享的依赖检查规则，基于 [dependency-cruiser](https://github.com/sverweij/dependency-cruiser)：检查代码之间的引用是否符合分层约定，禁止循环依赖，并检查依赖卫生（用到的包要声明、业务代码不引用开发依赖和测试文件等）。每条规则报错时都写明了应该怎么改。

本文只是速查。完整的文档在文档站的「依赖检查」，源文件在仓库的 [`docs/guide/depcheck/`](https://github.com/yue1123/ruleo/blob/main/docs/guide/depcheck/index.md)，本地用 `pnpm docs:dev` 查看。

## 使用

1. 安装：

   ```sh
   pnpm add -D dependency-cruiser @ruleo/depcruise-config
   ```

2. 在应用根目录新建 `.dependency-cruiser.ts`：

   ```ts
   import { defineConfig } from '@ruleo/depcruise-config'

   export default defineConfig({ framework: 'vue' })
   ```

   create-vue 生成的项目，路径别名写在 `tsconfig.app.json`，要加上 `tsConfig: 'tsconfig.app.json'`。

3. 在 `package.json` 加脚本：

   ```json
   {
     "scripts": {
       "depcheck": "depcruise src --config .dependency-cruiser.ts --output-type err-long"
     }
   }
   ```

需要 Node 22.22.2+、24.15+ 或 26+。每一步的说明和怎么确认生效，见 [接入项目](https://github.com/yue1123/ruleo/blob/main/docs/guide/depcheck/setup.md)。

## 预设

| `framework` | 内容                                                                    |
| ----------- | ----------------------------------------------------------------------- |
| `'vue'`     | 分层 + 循环依赖 + 依赖卫生 + 接口 mock + Vue 特有的约束，共 25 条规则   |
| `'react'`   | 分层 + 循环依赖 + 依赖卫生 + 接口 mock + React 特有的约束，共 24 条规则 |

Vue 的分层：

```
router → views → components → composables → stores → api → types / utils
```

React 的分层（`services/`、`store/`、`lib/` 分别算 api、stores、utils 层）：

```
router → pages → components → hooks → api / stores → types / utils
```

其中 `http-package-only-in-api` 只在写了 `httpPackage`（请求层本地包的目录，如 `'packages/http'`）时生效。

每条规则管什么、为什么、怎么改，见 [Vue 预设](https://github.com/yue1123/ruleo/blob/main/docs/reference/depcheck/vue.md)、[React 预设](https://github.com/yue1123/ruleo/blob/main/docs/reference/depcheck/react.md) 和 [通用规则](https://github.com/yue1123/ruleo/blob/main/docs/reference/depcheck/common.md)。

## 调整规则

```ts
defineConfig({
  framework: 'vue',
  // 规则名有补全，写错会报错
  rules: {
    'views-not-to-other-views': 'off', // 关闭
    'no-unused-files': { exclude: { to: ['^src/modules/'] } }, // 加例外（正则），追加在内置例外后面
    'not-to-dev-dep': { severity: 'warn', exclude: { from: ['^src/debug/'] } }, // 改级别 + 加例外
  },
  forbidden: [], // 追加规则，或整条替换某条内置规则
  options: {}, // dependency-cruiser 的选项，同名字段整个替换内置的；要在内置值上追加，用 builtInOptions() 取内置值
})
```

存量代码一时改不完，用 dependency-cruiser 的 baseline 记成已知违规，只拦新增的。写法见 [定制规则](https://github.com/yue1123/ruleo/blob/main/docs/guide/depcheck/customize.md)。

## 把配置读成数据

```ts
import { defineConfig, describeConfig } from '@ruleo/depcruise-config'

describeConfig(defineConfig({ framework: 'vue' }))
// { framework: 'vue', sourceDirectory: 'src',
//   layers: [{ name, directories, description, canImport }, …],   每层的目录、放什么、可以引用哪些层
//   conventions: [{ paths, description, rules }, …] }             分层以外的目录约定
```

按生效的配置给出（改了 `sourceDirectory`、关了规则都算进去），只认 `defineConfig` 的返回值本身。`pnpm ruleo info` 用它拿分层表，字段见 [通用规则：describeConfig](https://github.com/yue1123/ruleo/blob/main/docs/reference/depcheck/common.md#describe)。

## 维护

目录结构、怎么加规则、测试怎么写，见 [维护本包](https://github.com/yue1123/ruleo/blob/main/docs/contributing/depcheck.md)。
