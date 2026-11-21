# 快速开始

这一页带你给一个 Vite 项目（Vue 或 React）按顺序接入全部共享配置。每一步只给最少的配置，为什么这样写、还能怎么调整，见每步末尾链接的接入页。

只想接入其中某一个包的话，直接看它的接入页即可，各包之间没有强制依赖。

新建项目的话不用照这页一步步接入，直接用 [创建项目](./create/) 生成，生成的项目已经接好了全部配置。

## 环境要求 {#requirements}

| 工具       | 版本    | 说明                                                     |
| ---------- | ------- | -------------------------------------------------------- |
| pnpm       | —       | 文档按 pnpm 编写，没有适配其他包管理器                   |
| Node       | ≥ 22.18 | 配置文件用 TypeScript 写，由 Node 自带的类型擦除直接加载 |
| TypeScript | `~6.0`  | typescript-eslint 还不支持 TS 7                          |
| Vite       | 8.x     | 路径别名用的是 Vite 8 原生的 `resolve.tsconfigPaths`     |
| Git        | —       | 项目要在 Git 仓库里，Git hooks 才能安装                  |

下文以单包项目为例，所有文件都在项目根目录。monorepo 里哪些文件放根目录、哪些放各个包，见各包的接入页。

## 1. 安装依赖 {#install}

::: code-group

```sh [Vue]
pnpm add -D typescript@~6.0 vue-tsc @ruleo/ts-config \
  eslint oxlint jiti @ruleo/eslint-config \
  stylelint @ruleo/stylelint-config \
  dependency-cruiser @ruleo/depcruise-config \
  vite vitest jsdom @ruleo/vite-config \
  lefthook prettier @ruleo/lefthook-config
```

```sh [React]
pnpm add -D typescript@~6.0 @ruleo/ts-config \
  eslint oxlint jiti @ruleo/eslint-config \
  stylelint @ruleo/stylelint-config \
  dependency-cruiser @ruleo/depcruise-config \
  vite vitest jsdom @ruleo/vite-config \
  lefthook prettier @ruleo/lefthook-config
```

:::

各个插件、预设都是这些共享包自己的依赖，不用另外装。框架插件（`@vitejs/plugin-vue` / `@vitejs/plugin-react`）项目里本来就有。

## 2. TypeScript 配置 {#typescript}

`tsconfig.json` 管 `src/`，`tsconfig.node.json` 管配置文件：

::: code-group

```jsonc [Vue：tsconfig.json]
{
  "extends": "@ruleo/ts-config/vue-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"],
  },
  "include": ["src"],
}
```

```jsonc [React：tsconfig.json]
{
  "extends": "@ruleo/ts-config/react-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"],
  },
  "include": ["src"],
}
```

```jsonc [tsconfig.node.json]
{
  "extends": "@ruleo/ts-config/node.json",
  "include": [
    "vite.config.ts",
    "eslint.config.ts",
    "stylelint.config.ts",
    ".dependency-cruiser.ts",
  ],
}
```

:::

`paths` 用相对路径，不写 `baseUrl`；`types` 会替换预设里的列表，三项都要写全。详见 [接入 TypeScript 配置](./typescript)。

## 3. ESLint {#eslint}

`.oxlintrc.json`：

```json
{
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  "env": { "builtin": true, "es2026": true, "browser": true },
  "ignorePatterns": ["**/node_modules", "**/dist", "**/coverage"]
}
```

`eslint.config.ts`：

::: code-group

```ts [Vue]
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true })
```

```ts [React]
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname, react: true })
```

:::

`tsconfigRootDir` 是必填的。详见 [接入 ESLint](./eslint/setup)。

## 4. Stylelint {#stylelint}

`stylelint.config.ts`：

```ts
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig()
```

不需要框架开关，每类文件按扩展名自动套用对应的规则。详见 [接入 Stylelint](./stylelint/setup)。

## 5. 依赖检查 {#depcheck}

`.dependency-cruiser.ts`：

::: code-group

```ts [Vue]
import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({ framework: 'vue' })
```

```ts [React]
import { defineConfig } from '@ruleo/depcruise-config'

export default defineConfig({ framework: 'react' })
```

:::

路径别名写在 `tsconfig.json` 以外的文件里时（如 create-vue 的 `tsconfig.app.json`），要加 `tsConfig` 选项。`package.json` 里没有 `"type": "module"` 时会多打一段警告。详见 [接入依赖检查](./depcheck/setup)。

## 6. Vite {#vite}

`vite.config.ts`：

::: code-group

```ts [Vue]
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [vue(), conventions(), testing()],
})
```

```ts [React]
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [react(), conventions(), testing()],
})
```

:::

原来手写的 `resolve.alias` **必须删掉**，别名只写在 tsconfig 里。再新建测试的 setup 文件 `src/test-setup.ts`（不需要 setup 时可以是空文件）。详见 [接入 Vite](./vite/setup)。

## 7. Git hooks {#git-hooks}

`lefthook.yml`：

```yaml
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml
```

lefthook 的路径写错时会被静默忽略，第 9 步会确认。详见 [接入 Git hooks](./git-hooks/setup)。

## 8. 添加脚本 {#scripts}

在 `package.json` 里：

::: code-group

```json [Vue]
{
  "type": "module",
  "scripts": {
    "prepare": "lefthook install",
    "typecheck": "vue-tsc -p tsconfig.json && tsc -p tsconfig.node.json",
    "lint": "oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:fix": "oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:style": "stylelint \"src/**/*.{css,scss,vue}\" --cache --cache-location node_modules/.cache/stylelint/ --cache-strategy content",
    "lint:style:fix": "stylelint \"src/**/*.{css,scss,vue}\" --fix --cache --cache-location node_modules/.cache/stylelint/ --cache-strategy content",
    "depcheck": "depcruise src --config .dependency-cruiser.ts --output-type err-long",
    "test": "vitest run",
    "verify": "pnpm typecheck && pnpm lint && pnpm lint:style && pnpm depcheck && pnpm test"
  }
}
```

```json [React]
{
  "type": "module",
  "scripts": {
    "prepare": "lefthook install",
    "typecheck": "tsc -p tsconfig.json && tsc -p tsconfig.node.json",
    "lint": "oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:fix": "oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:style": "stylelint \"src/**/*.{css,scss}\" --cache --cache-location node_modules/.cache/stylelint/ --cache-strategy content",
    "lint:style:fix": "stylelint \"src/**/*.{css,scss}\" --fix --cache --cache-location node_modules/.cache/stylelint/ --cache-strategy content",
    "depcheck": "depcruise src --config .dependency-cruiser.ts --output-type err-long",
    "test": "vitest run",
    "verify": "pnpm typecheck && pnpm lint && pnpm lint:style && pnpm depcheck && pnpm test"
  }
}
```

:::

- `prepare` 让 `pnpm install` 之后自动安装 Git hooks
- `typecheck` 这个名字不能改：提交时的类型检查调用的就是它
- `lint:style` 的 glob 只列项目里真有的扩展名
- `verify` 是改完代码后跑的完整检查；monorepo 里用 Turborepo 组合，见 [检查在哪里运行](./workflow#after-change)

## 9. 确认生效 {#verify}

```sh
pnpm install   # 触发 prepare，安装 Git hooks
pnpm dev       # 生成 src/environment.d.ts（项目里有带 VITE_ 前缀的环境变量时）
pnpm verify
```

`pnpm verify` 通过后，再按 [接入 Git hooks](./git-hooks/setup#verify) 里「确认生效」一节做一次提交，确认 hooks 在运行。第一次接入的老项目，`pnpm verify` 多半会报出一批问题：能自动修的先跑 `pnpm lint:fix` 和 `pnpm lint:style:fix`；依赖检查一时改不完的，见 [定制依赖检查规则](./depcheck/customize#baseline) 里「现有代码一时改不完」一节。

## 下一步 {#next}

- 配好编辑器，写代码时就能看到问题：[编辑器设置](./editor)
- 了解每项检查在什么时候运行：[检查在哪里运行](./workflow)
- 把各包的「处理报错」页发给团队里写代码的人（和 agent）：[ESLint](./eslint/fixing)、[Stylelint](./stylelint/fixing)、[依赖检查](./depcheck/fixing)、[Vite](./vite/fixing)、[Git hooks](./git-hooks/daily-use)
