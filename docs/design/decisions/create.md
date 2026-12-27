# 创建项目：模板放独立仓库，按模板固定质量工具，用层组合

- 状态：试验中
- 日期：2026-11-20

## 背景

需要一个类似 create-vue 的命令来创建新项目。模板有好几套：Vue 应用、React 应用、工具库、Vue / React 组件库。它们都要沿用本仓库共享包提供的同一套规范（TS、lint、样式检查、依赖检查、Git hooks、测试）。

模板会比 CLI 改得勤快得多：升级某个依赖、调整一个配置文件，都不应该要求 CLI 重新发版。

## 决策

### CLI 和模板分开

- CLI 是本仓库的 `packages/create`（`@ruleo/create`，命令 `create-ruleo`，可以用 `pnpm create @ruleo` 调用），只负责流程：拉取模板仓库 → 选模板 → 按层组合 → 写入目标目录 → `git init`
- 模板放在一个**独立的 git 仓库**里，CLI 运行时拉取。默认拉 `main`，模板仓库合并后马上生效；`--ref` 可以指定分支、tag 或 commit
- 模板仓库的地址用 `--source` 指定，可以是 git 地址，也可以是本地目录（调试模板用）。不写时用默认的模板仓库 [ruleo-templates](https://github.com/yue1123/ruleo-templates)（`packages/templates/src/source.ts` 的 `DEFAULT_SOURCE`），见 [修订](#revision-default-source)

### 模板仓库的结构

```
templates.json        清单：schemaVersion + 每个模板的说明和用到的层
layers/<层>/          几个模板共用的文件，如 base（TS、Prettier、lefthook、.gitignore）、eslint、stylelint
templates/<模板>/     这个模板独有的文件，最后叠加
```

```json
{
  "schemaVersion": 1,
  "templates": {
    "vue-app": {
      "description": "Vue 应用（Vite + Vue Router + Pinia + TanStack Query）",
      "layers": ["base", "eslint", "stylelint", "depcheck", "knip", "vitest", "msw"]
    }
  }
}
```

组合规则（`src/compose.ts`）：

- 按 `layers` 的顺序叠加 `layers/<层>/`，最后叠加 `templates/<模板>/`；模板仓库里其他文件（README、CI 配置）不会进入生成的项目
- `package.json` 出现在多个层里时**深合并**：对象逐个键合并，数组合并去重；同一个键在两个层里写了不同的值时报错
- 其他文件出现在多个层里时报错，不互相覆盖
- 生成后 `package.json` 的 `name` 改成项目名，依赖按字母排序

CLI 读到不认识的 `schemaVersion` 时报错，提示升级 CLI。

### 质量工具按模板固定，不给使用者开关

用哪些工具由模板的 `layers` 决定，创建时不问使用者。不同类型的项目工具确实不同（工具库没有样式，就没有 Stylelint；没有分层，就不用 depcruise 的分层规则），但这些差异由模板决定，不由使用者选择。

将来创建时要问的，只有业务上的选择（路由、状态管理、CSS 方案、组件库要不要文档站等）。第一版只问项目名和模板。

### TS 必选

所有模板都用 TS，不提供 JS 版本。

## 原因

**为什么模板放独立仓库**：模板改得比 CLI 勤快。模板放在 CLI 包里，每次改模板都要发 CLI；放在独立仓库，改完合并就生效。

**为什么用 git 拉取，而不是下载 tarball（giget 等）**：模板仓库是私有的。用 `git clone` 时，开发者已有的 SSH key 或 git 凭据直接生效，GitHub 和自建 GitLab 的写法完全一样，不用为 CLI 另外配置 token。模板仓库很小，`--depth 1` 克隆的速度差别可以忽略。

**为什么质量工具不做成开关**：

- 共享规范的意义在于所有项目都一样。只要能在创建时关掉 ESLint，就会有项目为了「先跑起来」关掉，之后很少有人再补
- 每个开关都让组合数翻倍，模板仓库的 CI 要覆盖所有组合才能保证不出错
- 嫌某条规则太严时，正确的做法是用共享包的 `rules` 选项调整这条规则，改动留在项目的配置文件里，review 时看得见；而关掉整个工具不会留下任何记录

**为什么用「层 + 深合并」，而不是「完整模板 + 按清单删除」或 EJS 条件模板**：

- 按清单删除：删掉工具的同时，还要改 scripts、lefthook、`.vscode` 里引用它的地方，每加一个工具都要补删除规则
- EJS 条件模板：模板文件本身不是合法代码，没法直接 lint 和 typecheck，写错了要生成项目后才发现
- 层是普通文件，每层只放自己的东西；需要在多个层里各写一部分的只有 `package.json`，所以只给它做合并

**为什么重复文件报错而不是后面的层覆盖前面的**：静默覆盖会把层之间的冲突藏起来，改了一个层却发现某个模板没生效。报错时要么把文件挪到模板自己的目录，要么拆开。

**为什么 TS 必选**：整套配置都以 TS 为前提（`eslint.config.ts`、`vite.config.ts`、typecheck、depcruise 配置都是 TS）。提供 JS 版本相当于每个模板的每个源文件都要维护两份。

## 代价与约束

- 依赖版本写在模板仓库的 `package.json` 里，CLI 不改写。模板仓库要自己保持依赖最新（如 Renovate）
- 模板是否能用，由模板仓库自己的 CI 保证：用 CLI 生成每个模板，安装依赖后跑一遍检查。本仓库只用测试用的假模板测 CLI 的组合和报错
- `@ruleo/*` 共享包还没有发布，在那之前生成的项目装不上依赖；本地调试时先在各包里 `pnpm pack`，再用 pnpm 的 `overrides` 把它们指到这些 tarball（`file:`）。不要用 `link:` 指到包目录：依赖会从本仓库的 `node_modules` 解析，和发布后不一样（实测 Stylelint 检查 `.vue` 时会找不到 `postcss-html`）
- 需要本机有 git
- `package.json` 以外的 JSON 文件不合并：几个层都需要的配置（如 `.vscode/extensions.json`）要么放在一个层里，要么由各模板自己提供

## 后续

- 业务选项（路由、状态管理、CSS 方案）：在 `templates.json` 里为模板声明可选的层，创建时询问
- 和 [CLI 与 skill](./cli-skills) 里的统一 CLI 是什么关系：`pnpm create` 要求包名以 `create` 结尾，所以先单独成包（2026-12-18：并进了 ruleo，见下面的修订）

用法见 [创建项目](/guide/create/)，模板仓库怎么组织见 [维护模板仓库](/guide/create/templates)。

## 修订：流程并进 ruleo create，生成的项目记下来源（2026-12-18） {#revision-create}

CLI 的流程搬进了 `@ruleo/cli` 的 `create` 插件（`ruleo create`），拉取、组合、写入的库改名为 `@ruleo/templates`，`@ruleo/create` 只剩把参数转给 `ruleo create` 的一行，`pnpm create @ruleo` 的用法不变。原因和取舍见 [ruleo CLI 的修订](./ruleo-cli#revision-create)。

本篇的决策都不变：模板仍在独立仓库、按层组合、质量工具不给开关。变的有两处：

- 生成时在根目录 `package.json` 的 `ruleo.template` 里记下模板名、层和来源（按 git 拉取时的地址、ref、提交），见 [参考](/reference/create#provenance)。「代价与约束」里「CLI 不改写模板」多了这一处例外
- 报错按 ruleo 的约定：退出码 `2`，带 `CREATE_*` 的 code；没写 `--source` 时先用 `ruleo.config.ts` 的 `generate.source`

## 修订：模板只留最少的示例，说明按主题分开（2026-12-26） {#revision-lean}

模板原来自带错误提示组件（`ToastList`、`useToast`）、错误文案、`main.ts` 里的全局提示和 401 去重，起始页上却看不到它们，拿到项目的人不知道这些代码是干什么的，选定组件库后又要先删掉。改成：

- **只留走得通的最短一条**：起始页有一个「Hello World」按钮，点了请求接口、换成返回的内容，从 `types/` 到页面每层一个小文件，由 MSW 模拟。toast、401、解包、上传去掉，写法放进项目的 `docs/http.md`，用到时照着加
- **样式用 Tailwind**，作为 `tailwind` 层进模板，起始页全用类名写
- **`AGENTS.md` 只留命令、必须遵守的规则和索引**：原来有两百多行，每次对话都整份加载。具体写法按主题拆进项目的 `docs/`，做到哪类事才读哪篇
- **模板来源写进 `ruleo.config.ts`**，见 [ruleo CLI 的修订](./ruleo-cli#revision-template-config)
- **组件是目录，测试进 `__tests__/`**：由 `@ruleo/eslint-config` 检查，见 [组件目录](/reference/eslint/ruleset#vue-components)、[测试放在哪](/reference/eslint/ruleset#tests-directory)
- **语言文件按需加载**：每种语言单独打包。没翻译的 key 显示中文，所以中文总会加载

考虑过说明不进项目，加一条 `ruleo guide <主题>` 从模板仓库拉取。没有采用：要多维护一条命令，没有网络或没有仓库权限时看不到。放在项目里直接就能读，也能按项目的情况改。

代价：新项目里请求失败时默认没有提示，要自己接上；说明在创建时复制一份，模板改了要跑 `ruleo upgrade-template` 才跟上；agent 也可能不去读 `docs/`，所以违反了会出错的几条仍然写在 `AGENTS.md`。

## 修订：模板预设 Turborepo（2026-12-27） {#revision-turbo}

模板原来没有 turbo：`pnpm verify` 是一串 `&&`，每次全部重跑，前一项失败就看不到后面的。请求层拆成本地包 `packages/http` 以后，项目其实已经是 pnpm workspace，脚本里要写 `pnpm -r --include-workspace-root` 才能两边都跑。现在预设 `turbo.json`，新增 `turbo` 层放依赖和 `turbo:check` 脚本，`turbo.json` 和 `verify` 一样按用到的层写在模板里。

- **应用仍然放在根目录**，不挪到 `apps/web/`：只有一个应用时根目录就是应用最简单，原因同 [请求层](./http-layer)。根目录的脚本要逐个写成 `//#脚本名`
- **`knip`、`turbo:check` 不缓存**：它们看整个仓库的引用和脚本，算不清输入有哪些。`lint` 从根目录连 `packages/` 一起查，所以把包里的源码也写进它的 `inputs`
- **`build` 不缓存**：产物里有 git commit 和构建时间，构建还会更新 `src/` 里生成的类型，命中缓存时都是旧的
- **`packages/` 下的包之间用 `transit` 连起来**：turbo 只把应用依赖到的包算进所有任务，应用还没用到的包互相引用时，被引用的变了，引用它的也要重新跑
- **`.env*` 算进所有任务**：`.env.local` 不提交，turbo 默认看不到它，不写的话改了环境变量还会用旧的构建结果
- **`test:e2e` 等 `typecheck` 和 `test` 跑完**：它先构建，构建会更新 `src/route-map.d.ts`，同时跑时另外两项读到的内容不确定
- **单独的脚本不经过 turbo**：应用在根目录，脚本里再写 `turbo run` 会调用到自己

实测（12 核）：全部重跑约 6 秒，没有改动时不到 1 秒。

代价：多一份要维护的配置，写错了多半不报错，所以 `verify` 里带着 `turbo:check`。`verify` 只打印失败的检查，通过时也可能有警告的 `lint:style`、`depcheck`、`i18n` 例外，在 `turbo.json` 里逐个写 `outputLogs`；新增会报警告的检查时要记得写。

## 修订：模板仓库公开，作为默认来源（2026-12-27） {#revision-default-source}

模板仓库原来叫 fe-templates，不公开，每次创建都要写 `--source`。现在和 `@ruleo/*` 一起公开，改名为 [ruleo-templates](https://github.com/yue1123/ruleo-templates)，写进 `DEFAULT_SOURCE`，`pnpm create @ruleo my-app -t vue-app` 就能用。

- **改名**：fe-templates 看不出和 ruleo 的关系。它和 npm 包 `@ruleo/templates` 名字接近，分工是：仓库里是模板的内容，包是读取和组合模板的代码
- **默认地址用 https**：公开仓库不用登录就能拉，没配 SSH key 的机器和 CI 也能用
- **项目记下了模板、没记下地址时仍然报错，不用默认的**：创建时地址里带着密码就不会写进 `ruleo.config.ts`，这样的项目来自别的仓库，换成默认的会悄悄拉错生成器、合并错模板

## 修订：`@ruleo/*` 的新版本由 CI 提 PR，合并后模板升版本号（2026-12-28） {#revision-upgrade-pr}

1.0 之前新功能也升 minor，`^0.1.0` 不包含 `0.2.0`，所以共享包每升一次 minor，模板没有别的改动也要改一次范围。现在由模板仓库的 CI 每天查 npm、提 PR，人来合并；合并后检查通过，再给模板打一个版本号（git tag）。操作见 [维护模板仓库](/guide/create/templates#upgrade-ruleo)。

- **不写 `latest`**：不兼容的版本会不经检查就进入新项目；`latest` 还会留在生成的项目里，实测 pnpm 10 的 `pnpm update`、删掉 lockfile 重装都会直接跨大版本；`ruleo deps` 不认识它，`upgrade-template` 更新了配置却带不动共享包的版本
- **不自动合并**：模板合并到 `main` 立即生效，什么时候让新项目用上新版本由人决定
- **由模板仓库去查，不由本仓库发版时通知**：跨仓库触发要多保管一个 token。代价是最多晚一天，着急时手动运行
- **没用 Renovate**：只需要升 `@ruleo/*`，它们版本相同、要一起改，一个小脚本就够，也不用给第三方应用授权。第三方依赖仍然手动升级，以后要自动化时再考虑它
- **版本号只记在 git tag 上**：写进文件的话，CI 每次都要往 `main` 再提交一次。项目记下的仍然是提交，`upgrade-template` 不受影响

代价：公开仓库 60 天没有动静时，GitHub 会停掉定时任务，要到 Actions 页面重新启用。
