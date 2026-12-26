# 接入已有项目

这一页带你给一个已有的 Vite 项目（Vue 或 React）接入全部共享配置。要做的事只有三件：装依赖、写几份薄配置、加脚本。

::: tip 新建项目不用照这页做
用 [`create-ruleo` 创建](./getting-started) 的项目已经接好了。给已有项目接入时，也可以先生成一个项目放在旁边，把里面的配置文件抄过来再改，每个文件的内容见 [认识生成的项目](./project)。
:::

## 环境要求 {#requirements}

| 工具       | 版本                    | 说明                                                                                                     |
| ---------- | ----------------------- | -------------------------------------------------------------------------------------------------------- |
| pnpm       | —                       | 文档按 pnpm 编写，没有适配其他包管理器                                                                   |
| Node       | 22.22.2+、24.15+ 或 26+ | 共享包和它们用到的工具（stylelint、jsdom 等）要求这些版本，见 [快速开始](./getting-started#requirements) |
| TypeScript | `~6.0`                  | typescript-eslint 还不支持 TS 7                                                                          |
| Vite       | 8.x                     | 路径别名用的是 Vite 8 原生的 `resolve.tsconfigPaths`                                                     |
| Git        | —                       | 项目要在 git 仓库里，Git hooks 才能安装                                                                  |

下文以单包项目为例，所有文件都在项目根目录。各包之间没有强制依赖，只想接入其中几个的话，看对应的小节和它链接的接入页。

## 1. 安装依赖 {#install}

```sh
pnpm add -D typescript@~6.0 @types/node @ruleo/ts-config \
  eslint oxlint jiti @ruleo/eslint-config \
  stylelint @ruleo/stylelint-config \
  dependency-cruiser @ruleo/depcruise-config \
  vite vitest jsdom @testing-library/jest-dom @ruleo/vite-config \
  knip \
  lefthook@~2.2.2 prettier secretlint @ruleo/lefthook-config
```

Vue 项目再装 `vue-tsc`，用它代替 `tsc` 检查 `.vue` 文件。各个插件、预设都是共享包自己的依赖，不用另外装。`secretlint` 给提交时的密钥扫描用，**不装时这一项直接跳过，不会报错**，见 [密钥扫描怎么打开](./git-hooks/faq#secrets)。

## 2. 写配置文件 {#configs}

### TypeScript {#typescript}

`tsconfig.app.json` 管 `src/`，`tsconfig.node.json` 管配置文件，`tsconfig.json` 只做入口，编辑器靠它找到另外两份：

::: code-group

```json [tsconfig.json]
{
  "files": [],
  "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.node.json" }]
}
```

```json [Vue：tsconfig.app.json]
{
  "extends": "@ruleo/ts-config/vue-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]
  },
  "include": ["src", "src/**/*.vue"]
}
```

```json [React：tsconfig.app.json]
{
  "extends": "@ruleo/ts-config/react-app.json",
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]
  },
  "include": ["src"]
}
```

```json [tsconfig.node.json]
{
  "extends": "@ruleo/ts-config/node.json",
  "include": [
    "vite.config.ts",
    "eslint.config.ts",
    "stylelint.config.ts",
    ".dependency-cruiser.ts",
    "knip.config.ts"
  ]
}
```

:::

`paths` 用相对路径，不写 `baseUrl`。`types` 会整个替换预设里的列表，三项都要写全。Vue 项目的 `include` 要显式带上 `.vue`。详见 [TypeScript 配置](./typescript)。

### ESLint {#eslint}

::: code-group

```ts [eslint.config.ts]
import { defineConfig } from '@ruleo/eslint-config'

// React 项目把 vue: true 换成 react: true
export default defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true })
```

```json [.oxlintrc.json]
{
  "extends": ["./node_modules/@ruleo/eslint-config/oxlintrc.json"],
  "env": { "builtin": true, "es2026": true, "browser": true },
  "ignorePatterns": ["**/node_modules", "**/dist", "**/coverage"]
}
```

:::

两个文件都要有，`tsconfigRootDir` 是必填的。详见 [接入 ESLint](./eslint/setup)。

### Stylelint {#stylelint}

```ts
// stylelint.config.ts
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig()
```

不需要框架开关，每类文件按扩展名自动套用对应的规则。详见 [接入 Stylelint](./stylelint/setup)。

### 依赖检查 {#depcheck}

```ts
// .dependency-cruiser.ts
import { defineConfig } from '@ruleo/depcruise-config'

// React 项目写 framework: 'react'
export default defineConfig({ framework: 'vue' })
```

路径别名不写在 `tsconfig.json` 里时（如 create-vue 的 `tsconfig.app.json`），要加 `tsConfig` 选项。详见 [接入依赖检查](./depcheck/setup)。

### Vite {#vite}

```ts
// vite.config.ts（第一行给 test 字段带上类型）
/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  // React 项目把 vue() 换成 @vitejs/plugin-react 的 react()
  plugins: [vue(), conventions()],
})
```

还有几件事：

- 和 tsconfig `paths` 重复的 `resolve.alias` 要删掉，否则会报错。别名只写在 tsconfig 里
- 有 `vitest.config.ts` 的，把里面的 `test` 字段挪进 `vite.config.ts`，删掉这个文件：它在，Vitest 就不读 `vite.config.ts`，约定在测试里失效
- 新建测试的 setup 文件 `src/test-setup.ts`，内容是 `import '@testing-library/jest-dom/vitest'`。不需要 setup 时不用建，在 `vite.config.ts` 里写 `test: { setupFiles: [] }`

详见 [接入 Vite](./vite/setup)。

### Knip {#knip}

```ts
// knip.config.ts
import type { KnipConfig } from 'knip'

const config: KnipConfig = {
  // 测试的 setup 文件由 conventions() 加进 Vitest，Knip 看不到；没有这个文件就去掉这一行
  entry: ['src/test-setup.ts'],
  // 共享包把预设解析成自己 node_modules 里的路径，Knip 执行配置后会误判，只当普通入口分析
  stylelint: { config: [], entry: ['stylelint.config.ts'] },
  // lefthook.yml 的 extends、共享 hooks 的脚本里用到，Knip 看不到
  ignoreDependencies: ['@ruleo/lefthook-config', 'secretlint'],
}

export default config
```

找出没人用的文件、导出和依赖。报出来的先确认真的没人用再删，见 [认识生成的项目：Knip](./project#knip)。

### Git hooks {#git-hooks}

```yaml
# lefthook.yml
extends:
  - node_modules/@ruleo/lefthook-config/lefthook.yml
```

路径写错时 lefthook 会静默忽略，第 4 步会确认。详见 [接入 Git hooks](./git-hooks/setup)。

提交时用 Prettier 格式化暂存的文件。项目里还没有 Prettier 配置的话，加一个 `.prettierrc`，生成的项目里是 `{ "semi": false, "singleQuote": true, "printWidth": 100 }`。

## 3. 添加脚本 {#scripts}

在 `package.json` 里：

```json
{
  "type": "module",
  "scripts": {
    "prepare": "lefthook install && git config pull.rebase true",
    "format": "prettier --write .",
    "typecheck": "vue-tsc -p tsconfig.app.json && tsc -p tsconfig.node.json",
    "lint": "oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:fix": "oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:style": "stylelint \"src/**/*.{css,scss,vue}\"",
    "depcheck": "depcruise src --config .dependency-cruiser.ts --output-type err-long",
    "knip": "knip",
    "test": "vitest run",
    "verify": "pnpm typecheck && pnpm lint && pnpm lint:style && pnpm depcheck && pnpm knip && pnpm test"
  }
}
```

- `prepare` 让 `pnpm install` 之后自动安装 Git hooks，并让这个仓库的 `git pull` 用 rebase，见 [保持提交历史是一条直线](./git-hooks/linear-history)
- `typecheck` 这个名字不能改：提交时的类型检查调用的就是它。React 项目把 `vue-tsc` 换成 `tsc`
- `lint:style` 的 glob 只列项目里真有的扩展名，React 项目去掉 `vue`

## 4. 确认生效 {#verify}

```sh
pnpm install   # 触发 prepare，安装 Git hooks
pnpm dev       # 项目里有带 VITE_ 前缀的环境变量时，生成 src/environment.d.ts
pnpm verify
```

再做一次提交，确认 hooks 在运行，见 [接入 Git hooks：确认生效](./git-hooks/setup#verify)。

老项目第一次跑 `pnpm verify`，多半会报出一批问题：

- 能自动修的先跑 `pnpm lint:fix` 和 `pnpm lint:style --fix`
- 依赖检查一时改不完的，不用关规则：先把现有的问题记成已知违规，只拦新增的，见 [现有代码一时改不完](./depcheck/customize#baseline)

## 下一步 {#next}

- [编辑器设置](./editor)：写代码时就能看到问题
- [日常开发流程](./workflow)：每项检查在什么时候运行、报错了怎么办
