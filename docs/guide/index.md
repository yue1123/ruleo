# 简介

ruleo 是一套前端项目的基建标准。类型、lint、样式、依赖方向、构建、提交，每一项都做成一个共享的 npm 包，项目里只留一份很薄的配置。

以 ESLint 为例。项目里的配置只有三行，五百多条规则都在包里：

```ts
// eslint.config.ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true })
```

这些配置不用自己写。用 `create-ruleo` [创建项目](./getting-started) 时，它们都已经在项目里了。

## 三个部分 {#parts}

```mermaid
flowchart LR
  create([create-ruleo<br/>创建项目]) -->|生成| project[你的项目<br/>每个工具一份薄配置]
  project -->|extends / defineConfig| pkgs[共享包 @ruleo/*<br/>规则都在这里]
  class project ghHit
```

规则、默认值、报错文字都在共享包里，有改进时升级包的版本就能拿到。项目里的薄配置、脚本和编辑器设置由 `create-ruleo` 生成。

## 薄配置 {#thin-config}

`create-ruleo` 生成的 Vue 项目里，每个工具的配置是这样的：

| 工具       | 项目里的文件             | 写了什么                                     | 规则在哪                                  |
| ---------- | ------------------------ | -------------------------------------------- | ----------------------------------------- |
| TypeScript | `tsconfig.json`          | `"extends": "@ruleo/ts-config/vue-app.json"` | [`@ruleo/ts-config`](./typescript)        |
| ESLint     | `eslint.config.ts`       | `defineConfig({ …, vue: true })`             | [`@ruleo/eslint-config`](./eslint/)       |
| Stylelint  | `stylelint.config.ts`    | `defineConfig()`                             | [`@ruleo/stylelint-config`](./stylelint/) |
| 依赖检查   | `.dependency-cruiser.ts` | `defineConfig({ framework: 'vue', … })`      | [`@ruleo/depcruise-config`](./depcheck/)  |
| Vite       | `vite.config.ts`         | `plugins: [vue(), conventions()]`            | [`@ruleo/vite-config`](./vite/)           |
| Git hooks  | `lefthook.yml`           | `extends` 一行                               | [`@ruleo/lefthook-config`](./git-hooks/)  |

每个文件的完整内容见 [认识生成的项目](./project)。

配置做薄有三个好处：

- **不会越改越不一样**：规则只有包里的一份，各个项目不用各配一套
- **改动一眼看得出**：配置只有几行，项目调整了哪条规则，review 时就在这几行里
- **不用学新写法**：需要调整时，用的是各工具原生的写法，见 [调整规则](./customize)

生成的项目里还带着命令行 [ruleo](/cli/)（`@ruleo/cli`）：[用生成器新建页面、组件](./project#generators)、一个命令跑完所有检查、[看项目的结构和分层](/cli/usage#info)。另外有一个按需使用的包没有带：`@ruleo/tailwind-utilities`（[Tailwind 工具类](./tailwind)）。

## 约定写成检查 {#checks}

只写在文档里的约定，要靠人和 AI agent 自觉遵守。AI 写代码很快，但倾向于哪里方便就怎么写：组件里直接发请求、留一个 `any`、改了依赖忘了更新 lockfile。

所以每条能检查的约定都写成工具的规则：编辑器里能看到，提交和跑完整检查时会被拦下。人和 agent 写的代码过的是同一套检查。

每条报错都写明应该怎么改。比如组件里直接调用了请求函数：

```
error components-not-to-api: src/components/UserCard/index.vue → src/api/user.ts
  components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用
  @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。
```

这套思路的完整说明见 [设计总览](/design/)。

## 从哪里开始 {#where-to-start}

- **先看全貌**：[地图](/map) 把创建项目、命令行、薄配置和共享包画成一张思维导图，点开能看到它们之间的关系
- **新建项目**：[快速开始](./getting-started)，几分钟创建并跑起一个项目
- **给已有的项目接入**：[接入已有项目](./existing-project)
- **在已接入的项目里写代码**：[日常开发流程](./workflow)。想查某条规则，到 [参考](/reference/) 里按名字找
