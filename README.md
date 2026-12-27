# ruleo

面向 AI 编码时代的前端 Golden Path：用共享配置、项目模板和自动检查，让人和 AI agent 写的代码都符合同一套架构约定。

Golden Path（黄金路径）是平台工程里的说法，指一条配置齐全、有人维护的推荐路线，照着走最省事。在 ruleo 里，类型、lint、样式、依赖方向、构建、提交，每一项都做成一个共享的 npm 包，项目里只留一份很薄的配置。

> [!WARNING]
> 项目还在实验阶段，写法随时可能变。`@ruleo/*` 还没有发布到 npm，现在只能克隆仓库试用，见 [试用](#试用)。

## 用起来是什么样

项目里的 ESLint 配置只有三行，规则都在包里：

```ts
// eslint.config.ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({ tsconfigRootDir: import.meta.dirname, vue: true })
```

违反约定时，报错会写明怎么改。比如组件里直接调用了请求函数：

```
error components-not-to-api: src/components/UserCard.vue → src/api/user.ts
  components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用
  @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。
```

## 思路

- **约定写成检查**：只写在文档里的约定要靠自觉，所以能检查的都写成工具的规则，人和 agent 过同一套
- **报错写明怎么改**：报错的读者也包括 agent，看到报错就知道代码该挪到哪、换成什么写法
- **收紧绕过检查的写法**：`any`、`eslint-disable` 这类捷径，能禁止的禁止，禁止不了的要写明原因；agent 改了关键配置，要人确认后才能提交
- **规则只有一份**：规则在包里统一维护，项目升级版本就能拿到改进，需要不同做法时用各工具原生的写法覆盖

完整的说明见 [设计总览](docs/design/index.md)。

## 有哪些包

每个包可以单独使用。

| 包                                                          | 做什么                                                               |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| [`@ruleo/ts-config`](configs/ts-config/)                    | tsconfig 预设，分 Node、React、Vue                                   |
| [`@ruleo/eslint-config`](configs/eslint-config/)            | lint 规则，ESLint 为主，oxlint 先跑一批快的                          |
| [`@ruleo/stylelint-config`](configs/stylelint-config/)      | 样式检查                                                             |
| [`@ruleo/depcruise-config`](configs/depcruise-config/)      | 依赖检查：分层方向、循环依赖、依赖卫生，有 Vue 和 React 两套预设     |
| [`@ruleo/vite-config`](configs/vite-config/)                | Vite 和 Vitest 的约定，做成一个插件，只补你没写的选项                |
| [`@ruleo/lefthook-config`](configs/lefthook-config/)        | Git hooks：提交时检查并自动修复暂存的文件                            |
| [`@ruleo/cli`](packages/cli/)                               | 命令 `ruleo`：跑完所有检查、看项目结构、升级依赖、同步 AI 工具配置等 |
| [`@ruleo/create`](packages/create/)                         | `pnpm create @ruleo`：从模板创建配好以上工具的项目                   |
| [`@ruleo/tailwind-utilities`](packages/tailwind-utilities/) | Tailwind CSS v4 的工具类，目前有扩大点击范围的热区                   |
| [`@ruleo/frame`](packages/frame/)                           | 逐帧执行的调度器，接口和 Motion 的 `frame` 一致                      |

`packages/templates` 是 `create` 和 `generate` 内部用的库，不用单独安装。

## 试用

需要 Node 22.22.2+、24.15+ 或 26+（不支持 23、25）和 pnpm。克隆仓库后，在根目录运行：

```sh
corepack enable
pnpm install
pnpm ruleo --help    # 看有哪些命令
pnpm ruleo info      # 用它看看本仓库的结构
pnpm docs:dev        # 在本机打开文档站
```

也可以在别的项目里直接运行仓库里的命令：

```sh
node <仓库路径>/packages/cli/src/bin.ts info
```

用模板创建项目时默认从 [ruleo-templates](https://github.com/yue1123/ruleo-templates) 拉取，它会和 `@ruleo/*` 一起公开；在那之前用 `--source` 指定模板仓库的地址或本地目录。

## 文档

文档站还没有部署，先用 `pnpm docs:dev` 在本机看，或者直接读 [`docs/`](docs/) 下的源文件：

- [指南](docs/guide/index.md)：怎么接入、怎么处理报错、怎么调整规则
- [参考](docs/reference/index.md)：每个包的规则和选项
- [CLI](docs/cli/index.md)：`ruleo` 的命令和插件
- [设计](docs/design/index.md)：为什么这样设计，每个选型的理由

## 参与开发

怎么提 issue、怎么提交改动见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题见 [SECURITY.md](SECURITY.md)。仓库结构和各个包的维护说明见 [在仓库里开发](docs/contributing/index.md)。

## 许可证

[MIT](LICENSE)
