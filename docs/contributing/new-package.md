# 新增一个共享包

按下面的清单新建一个共享包。各项的写法以现有的包为准，`configs/stylelint-config/` 是一个结构完整、依赖不多的参照。

## 1. 命名和目录 {#naming}

- 配置预设（使用方在配置文件里引用，如 `@ruleo/eslint-config`、`@ruleo/ts-config`）：包名用 `@ruleo/xxx-config`，目录放在 `configs/xxx-config/`
- 其他包（命令行工具、库、进产物的运行时包，如 `@ruleo/templates`、`@ruleo/frame`）：包名直接写它是什么，目录放在 `packages/xxx/`
- 目录名和包名去掉 `@ruleo/` 后相同；`pnpm-workspace.yaml` 已经包含 `configs/*` 和 `packages/*`，不需要改

一个典型的配置预设：

```
configs/xxx-config/
├── src/
│   ├── index.ts       入口
│   └── modules.ts     外部模块统一在这里引入（ESLint、stylelint 两个包的做法）
├── test/
├── README.md          速查
├── package.json
├── tsconfig.json
├── eslint.config.ts
├── tsdown.config.ts
└── vitest.config.ts
```

## 2. package.json {#package-json}

```json
{
  "name": "@ruleo/xxx-config",
  "version": "0.1.0",
  "description": "一句话说明这个包做什么",
  "keywords": ["xxx"],
  "license": "MIT",
  "author": "yue1123",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/yue1123/ruleo.git",
    "directory": "configs/xxx-config"
  },
  "bugs": {
    "url": "https://github.com/yue1123/ruleo/issues"
  },
  "type": "module",
  "files": ["dist", "CHANGELOG.md", "README.md"],
  "exports": {
    ".": "./src/index.ts"
  },
  "publishConfig": {
    "access": "public",
    "exports": {
      ".": {
        "types": "./dist/index.d.mts",
        "default": "./dist/index.mjs"
      }
    }
  },
  "engines": {
    "node": "^22.22.2 || ^24.15.0 || >=26"
  },
  "scripts": {
    "build": "tsdown",
    "prepack": "tsdown",
    "typecheck": "tsc -p tsconfig.json",
    "lint": "oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "lint:fix": "oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
    "test": "vitest run"
  }
}
```

- 不用在包里放 LICENSE：`pnpm pack` 会把根目录的那份带进去
- `version` 写成和其他包现在的一样，之后由 [发版流程](./release) 统一改；`CHANGELOG.md` 也由它生成，要写进 `files`
- `description`、`repository`（`directory` 写本包的目录）、`bugs`、`publishConfig.access` 都要写：前几项显示在 npm 页面上，`access` 不写时带 scope 的包按私有发布，会失败
- `exports` 指向源码，仓库里不构建；`publishConfig.exports` 在发布时换成 tsdown 的产物。原因和发布方式见 [在仓库里开发：共享包的共性约束](/contributing/#constraints)
- 运行时要用的包放 `dependencies`；包要检查的工具本身（如 `eslint`、`stylelint`）是 `peerDependencies`，同时在 `devDependencies` 里装一份给自己的测试用
- `engines.node` 和根目录 `package.json` 写成一样的，见 [环境准备](/contributing/#setup)；只在浏览器里运行或只有 CSS 的包不写，免得限制使用方的 Node 版本（不写的包要加进 `packages/cli/test/repository.test.ts` 的 `NOT_ON_NODE`，否则那个测试会要求写上）
- `devDependencies` 里 `typescript` 的版本和根目录写成一样的（`~6.0`，typescript-eslint 还不支持 TS 7）
- `devDependencies` 里用 `workspace:*` 引用 `@ruleo/eslint-config` 和 `@ruleo/ts-config`
- `typecheck`、`lint`、`test` 这三个脚本名不要改：根目录的 `turbo.json` 按这些名字定义任务，`pnpm verify` 才会跑到；提交时的 Git hooks 也按 `typecheck` 这个名字找，没有的包会被悄悄跳过（见 [Git hooks 规则参考](/reference/git-hooks/rules)）

上面这几条（发布信息、`engines.node`、`typescript` 的版本、`typecheck` 脚本）由 `packages/cli/test/repository.test.ts` 检查，漏了 `pnpm verify` 会失败。

## 3. 工具配置 {#tool-configs}

**tsconfig.json**：运行在 Node 上的包（配置、脚本、CLI）只要一个，继承 `@ruleo/ts-config/node.json`，把源码、测试和配置文件都包含进来：

```json
{
  "extends": "@ruleo/ts-config/node.json",
  "include": ["src", "test", "eslint.config.ts", "tsdown.config.ts", "vitest.config.ts"],
  "exclude": ["test/fixtures"]
}
```

有浏览器代码的包（如 `playground/react`）才分成两个：`tsconfig.json` 管 `src/`，`tsconfig.node.json` 管配置文件。同一个包的两个 tsconfig 要继承不同的共享配置，否则会写同一个 tsbuildinfo、互相覆盖。

**eslint.config.ts**：必须传 `tsconfigRootDir`，原因见 [ESLint 常见问题](/guide/eslint/faq#tsconfig-root-dir)。故意违规的测试样例在这里忽略：

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig(
  { tsconfigRootDir: import.meta.dirname },
  { ignores: ['test/fixtures/**'] },
)
```

oxlint 用仓库根目录的 `.oxlintrc.json`，包里不用另写。

**tsdown.config.ts** 和 **vitest.config.ts**：照抄 `configs/stylelint-config/` 的，按需改入口和测试超时。

## 4. 测试 {#tests}

按 [在仓库里开发：测试的写法](/contributing/#testing) 写：真实运行工具，每个例外都有用例。再加一个 `test/package.test.ts`，打包后确认发布出去的产物和源码行为一致。

## 5. 接进 turbo {#turbo}

新增或改了 `package.json` 的脚本后运行：

```sh
pnpm ruleo turbo-discover
```

它会报告哪些脚本该进 turbo、怎么配。`typecheck`、`lint`、`test` 已经在根目录 `turbo.json` 里定义，通常不用改；任务需要额外的输入时（比如测试依赖仓库根目录的某个文件），在包里加一个 `turbo.json`，用 `"extends": ["//"]` 继承根目录的配置，参照 `configs/eslint-config/turbo.json`。报告里「需要人判断」的脚本，判断后写进本包 `package.json` 的 `turboDiscover`，写法见 [turbo-discover](/guide/turbo)。

## 6. 提交时的人工确认 {#risky-paths}

新包里的 `tsconfig.json`、`eslint.config.ts` 等工具配置属于关键配置，但 Git hooks 的 `risky-paths` 会放行它们：离它最近的 `package.json` 也是这次新增的（即整个包是新的），就不需要人工确认。新增的测试快照同样放行。已有包里新增或修改这些文件，仍然需要确认。仓库的第一次提交（还没有任何提交时）整体放行。细节见 [架构决策：Git hooks](/design/decisions/git-hooks) 中 2026-11-18 的修订。

## 7. README 和文档站 {#docs}

- **README.md** 写成速查：开头一句话说明是什么，写明「本文只是速查」并指向文档站；然后是安装、最小配置、选项表。链接写成 `https://github.com/yue1123/ruleo/blob/main/…` 的完整地址，npm 页面上打不开相对链接
- **文档站** 按 [写文档与架构决策](./docs#where) 的分类放：
  - 指南 `docs/guide/<包>/`：概览（先展示生成的项目里那份配置）、处理报错、定制、常见问题、接入，按需取舍，写法见 [指南怎么写](./docs#guide-style)
  - 参考 `docs/reference/<包>/`：规则、预设、选项
  - 贡献 `docs/contributing/<包>.md`：维护本包
- 在 `docs/.vitepress/config.ts` 的侧边栏里加上这些页面：概览和日常使用的页面放进「工具」，接入页放进「进阶 → 接入已有项目」
- 模板带上了这个包的话，在 [简介](/guide/#thin-config) 的薄配置表里加一行，并在 [认识生成的项目](/guide/project#configs) 里展示它的配置文件
- 在 [地图](/map) 上加一个节点和它的关系，否则文档站构建失败，见 [更新地图](./docs#map)
- **架构决策**：为什么要有这个包、为什么这样设计，写一篇 `docs/design/decisions/xxx.md`，写法见 [写一篇架构决策](./docs#decisions)

## 8. 收尾 {#finish}

- 需要 agent 遵守的约定：能做成检查的做成检查，报错里写清怎么改；做不成的写进这个包的维护页（`docs/contributing/`）。不给包单独写 `CLAUDE.md`：对照实验里它没有让 agent 做得更好（只有会在使用者机器上执行东西、改使用者文件的 `ai`、`generate`、`completion` 插件留着安全告诫）。根目录的 `CLAUDE.md` 只放对所有包都适用、检查又查不出来的
- 写一份变更说明（`pnpm changeset`），并到 npm 上占位、登记可信发布者，见 [发版：首次发布](./release#first)
- 运行 `pnpm verify`，全部通过
