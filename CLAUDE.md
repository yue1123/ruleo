# ruleo

探索 AI 时代前端架构的实验项目：pnpm monorepo + Turborepo。`configs/`（配置预设）和 `packages/`（命令行工具、运行时包）是以 npm 包被安装的共享包，`playground/` 里的应用只用来试用和验证它们，不是要交付的产品。

这里只留对所有包都适用、检查查不出来的。改一个包之前读它的维护页：`docs/contributing/`（各共享包、新增包、写文档）、`docs/cli/development.md`（ruleo）；选型原因在 `docs/design/decisions/`。新的约定能做成检查的做成检查，做不成的写进维护页，不写到这里。

## 命令（在仓库根目录执行）

- `pnpm verify`：**改完代码必须跑**（Git hooks 只查这次提交的增量）。它只检查不改文件：lint 报错先跑 `pnpm lint:fix`，剩下的再手动改
- `pnpm ruleo info`：有哪些包、各有什么脚本；`pnpm ruleo info layers`：应用的分层表和目录约定，往 `playground/` 加代码前先看。其余命令见 `pnpm ruleo --help`
- 新增或改了 package.json 脚本后跑 `pnpm ruleo turbo-discover`，按它说的配 turbo
- 查一个文件实际生效的 lint 规则用 `eslint --print-config <文件>`（`pnpm lint:inspect` 是给人看的网页）

## 检查没过时

修代码，不要放宽检查。

- hook 拦住提交或推送时按它的提示修，不要用 `--no-verify` 或 `LEFTHOOK=0` 跳过
- `risky-paths` 拦下的是关键配置的改动：先尝试去掉这些改动；确实需要的，停下来把清单和理由告诉用户，由用户运行 `approve`，**不要自己运行**
- `pnpm install` 因为新依赖带安装脚本而失败时，停下来告诉用户是哪个包、脚本做什么；不要照提示跑 `pnpm approve-builds`，也不要自己改 `pnpm-workspace.yaml`
- Knip 报出来的先确认真的没人用（命令行参数里的路径、动态拼出的路径它看不到），没人用就删掉，只在同一文件里用的导出去掉 `export`；确实识别不到的引用才在 `knip.config.ts` 加入口或忽略并写原因
- Knip 误报依赖时改写法、不加忽略：`new URL('…/node_modules/.bin/xxx', import.meta.url)` 改成 `path.join`，注释里不写三斜线指令原文，`import.meta.resolve` 直接写字面量
- tsc 报 `TS5101`（`baseUrl`）时去掉 `baseUrl`、`paths` 写成 `./src/*`，不要照报错加 `ignoreDeprecations`
- 快照变了先看 diff，确认是想要的变化再 `test -u`

## 代码约定（lint 查不出来的）

- 文件开头的说明注释和第一条 import 之间空一行：紧贴着的注释会被 `lint:fix` 当成那条 import 的注释，排序时一起移走
- `lint:fix` 会把标识符里的缩写改成全称，改出 `arguments_` 这种名字时手动换成有意义的
- 应用内用 `@/` 引用 `src/`，跨包用 `@ruleo/xxx`，不用相对路径跨包
- 测试：`configs/*`、`packages/*` 放各包的 `test/`；`playground/` 里放源文件旁边的 `__tests__/`（`src/` 里平铺的测试 lint 会报），测试配置写在 `vite.config.ts`，不另建 `vitest.config.ts`
- 改动影响使用共享包的人时，加一份变更说明 `.changeset/<名字>.md`，写法见 `docs/contributing/release.md`；版本号和 `CHANGELOG.md` 由 CI 改，不要手动改，也不要在本机发布

## 文档

- 改了规则、选项、报错文字、命令，同步文档站对应的页面；一页放哪类、怎么写见 `docs/contributing/docs.md`
- 共享包改了分层、报错处理方式、hooks 行为，同步模板仓库的 `templates/<模板>/docs/`（`AGENTS.md` 只放索引和必须遵守的规则）；改了入口写法，同步 `docs/guide/project.md` 和各工具的概览页（它们原样展示模板里的配置文件）
- 做出或推翻架构选型时在 `docs/design/decisions/` 写一篇（格式见 `docs/contributing/docs.md`）；被推翻的不删，状态改为「已废弃」并链接到新决策

## 提交信息

Conventional Commits。简单改动只写一行标题；涉及多处的，空一行后用 2～5 条 `- ` 各写一句改了什么，不罗列文件名。不加 `Co-Authored-By: Claude …` 之类的署名行。
