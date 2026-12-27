# 维护创建项目（ruleo create）

本页写给修改「创建项目」的人。模板本身不在这个仓库里，改模板见 [维护模板仓库](/guide/create/templates)。

创建项目分在三个包里，实现只有一份：

| 包                                         | 做什么                                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `@ruleo/templates`（`packages/templates`） | 库：拉取模板仓库、读 `templates.json`、按层组合、写入、记下来源、`git init`。`ruleo create` 和 `ruleo generate` 共用 |
| `@ruleo/cli` 的 `create` 插件              | 命令 `ruleo create`：参数、提问、报错 code、输出                                                                     |
| `@ruleo/create`（`packages/create`）       | 只有一行转发：`pnpm create @ruleo` 只认这个包名，它把参数交给 `ruleo create`                                         |

为什么这样分，见 [架构决策：ruleo CLI 的修订](/design/decisions/ruleo-cli#revision-create)。

## 目录结构

```
packages/templates/
├── src/
│   ├── source.ts      # 拉取模板仓库：git fetch，或直接读本地工作区（按 .gitignore 筛）；拉到的是哪一份（origin）
│   ├── manifest.ts    # 读取并校验 templates.json
│   ├── compose.ts     # 按层组合文件：package.json 深合并，其他文件重复、只差大小写、文件和目录同名时报错
│   ├── generate.ts    # 检查目标目录、写入、改 name、记下来源、排序依赖、git init
│   ├── provenance.ts  # 模板来源：写进 ruleo.config.ts 的内容
│   ├── git.ts         # 运行 git：去掉 GIT_DIR 等变量，不受外层仓库影响
│   ├── upgrade.ts     # 三方合并：算出要改哪些文件、写入、输出补丁
│   ├── errors.ts      # TemplateError
│   ├── json.ts        # isRecord
│   ├── conflicts.ts   # 升级的冲突登记成 git 的合并冲突，再读回来
│   ├── latest.ts      # 模板仓库最新在哪个提交（git ls-remote）、两个版本对比的网页
│   └── index.ts       # 对外导出
└── test/              # 清单、组合、写入前的检查、来源

packages/cli/src/plugins/create/
├── index.ts           # 声明：参数
├── create.ts          # 执行：检查目录 → 确认 git → 拉取 → 选模板 → 生成 → 输出
├── conflicts.ts       # 冲突怎么交出去：--conflicts 的输出、给 AI 的那句话
├── check.ts           # upgrade-template --check：只查有没有更新；内核每天在后台运行的也是它
├── upgrade.ts         # upgrade-template 的执行：读 ruleo.config.ts 的 template → 拉取新旧两版 → 合并 → 输出
├── prompts.ts         # 没写目录、模板时在终端里问（@clack/prompts）
└── errors.ts          # CREATE_* 的 code，TemplateError 按步骤换成带 code 的报错

packages/cli/test/create/  # 端到端：进程内运行 ruleo create，临时模板仓库，真实拉取和 git init
└── errors.test.ts         # code 和参考页的报错表对照；插件的文字里不出现命令名

packages/create/
├── src/bin.ts         # 把 create 插到参数最前面，加载 @ruleo/cli/bin
└── test/bin.test.ts   # 起真实进程，确认参数、输出、退出码原样过去
```

## 几条设计约束

**只管流程，不管内容。** 模板文件、依赖版本都在模板仓库里，不要把模板文件加进本仓库，也不要改写模板的内容（除了根目录 `package.json` 的 `name` 和依赖排序，以及 `ruleo.config.ts` 里的模板来源）。这样改模板不需要发版。

**不加关闭质量工具的开关。** 用哪些工具由模板的 `layers` 决定。将来要加创建选项，只加业务上的选择（路由、状态管理、CSS 方案），实现方式是在 `templates.json` 里为模板声明可选的层。原因见 [架构决策：创建项目](/design/decisions/create)。

**`@ruleo/create` 里不放任何逻辑。** 它在加载 ruleo 的 bin 之前把 `create` 插进 `process.argv`，不另起进程：编译缓存、信号、退出码、后台检查更新都由 ruleo 的 bin 按它自己的位置处理。要改行为就改 `create` 插件，两种写法自然一致。所以 `create` 插件的报错和提示里**只写参数，不写命令名**（「加上 --template <模板>」，而不是「pnpm ruleo create … --template」）；内核自己报的参数错误写的是 `pnpm ruleo create`，这一点接受。`test/create/errors.test.ts` 会扫一遍插件的源码（注释除外），出现 `ruleo create`、`pnpm create`、`create-ruleo` 就失败。

**报错第一行是一句完整的修改方法。** 库里用 `TemplateError`，只有 `message`。`create` 插件按出错的步骤换成带 `CREATE_*` code 的 `UsageError`（`asCreateError` / `rethrowAs`），原文不改；新增一种报错时在 `errors.ts` 的 `CREATE_ERROR_CODES` 加一个，并在 [参考里的报错表](/reference/create#errors) 加一行；两边对不上时 `test/create/errors.test.ts` 会失败。

**不依赖模板仓库的检查放在拉取之前。** 目录名、目标目录、有没有 git 都先查，写错时不用白等一次拉取。

**git 子进程统一经过 `src/git.ts`。** 失败就要报错的用 `runGitOrThrow`（报错第一行传进去，后面附上 git 的原始报错），判断是否在仓库里用 `isInsideWorkTree`。底层的 `runGit` 去掉 `GIT_DIR`、`GIT_WORK_TREE` 等变量：在 git hook 里运行时这些变量指向外层仓库，继承下来会让 `git init`、`git checkout` 改到外层项目。传给 git 的地址和 ref 放在 `--` 之后，以 `-` 开头的值不会被当成选项。它读的是 `process.env`，ruleo 的测试里要改环境变量用 `vi.stubEnv`。

**用 git 之前不写任何文件。** 写完文件还要 `git init`，所以 `generate` 在写入之前先确认 git 可用；否则没装 git 时会留下写了一半的目录，照报错装好 git 再运行又撞上「不是空目录」。

**读本地工作区和按 git 拉取的结果要一致。** 本地目录在 git 仓库里时用 `git ls-files -co --exclude-standard` 列文件，跳过 `.gitignore` 忽略的文件（`.env.local` 之类的本地密钥、构建产物）。

**用 git 拉取，不下载 tarball。** 私有仓库直接用开发者已有的 git 凭据。拉取用 `git init` + `git fetch --depth 1` + `checkout FETCH_HEAD`，ref 才能是 commit。

**相对路径按调用方给的 cwd 解析。** `fetchSource`、`generate`、`checkTargetDirectory` 都接受 `cwd`：ruleo 的 `context.cwd` 不一定是进程的 cwd（测试里就不是）。本地目录在输出里一律写成绝对路径。这一条没有检查守着，库里新写的函数不要用 `process.cwd()`（`assertGitAvailable` 只跑 `git --version`，在哪个目录都一样，是唯一的例外）。

**模板来源写在 `ruleo.config.ts` 的 `template`，之后归项目。** 渲染时和别的模板文件放在一起，所以升级时三方合并会顺带更新提交，不用单独改写 TS 文件。本机的目录记成绝对路径并加一行注释：看得见，改得了；地址里带密码时不记，`ref` 跟着不记（不然会被套到默认仓库上）。校验在内核的 `core/config.ts`，加字段时两边一起改，同步 [参考](/reference/create#provenance)。

## 测试

- `pnpm --filter @ruleo/templates test`：改组合规则先在 `compose.test.ts` 加用例；改清单格式同时改 `manifest.test.ts`，结构有不兼容的变化时 `SCHEMA_VERSION` 加一；来源相关的在 `provenance.test.ts`
- `pnpm --filter @ruleo/cli test`：命令行行为、报错文字在 `test/create/create.test.ts`（没有终端的情况）；询问目录、选模板、取消在 `test/create/interactive.test.ts`，用 `test/terminal.ts` 的假终端驱动，真终端里的画面改了还要手动看一眼；`ruleo generate` 怎么用记下的来源在 `test/generate/generate.test.ts` 的「来源」
- `pnpm --filter @ruleo/create test`：只确认转发
- 改 `upgrade-template` 的合并规则（以记下的提交为基准三方合并，先算完全部改动再写）：先在 `packages/cli/test/create/upgrade.test.ts` 加用例，同步 [参考](/reference/create#upgrade)
- 冲突：登记和读回在 `packages/templates/test/conflicts.test.ts`，提交得了提交不了、交给 AI 的输出在 `packages/cli/test/create/conflicts.test.ts`。暂存区里的三份内容就是全部状态，不要另外记文件
- 查更新：`packages/templates/test/latest.test.ts` 测版本和链接，`packages/cli/test/create/check.test.ts` 测 `--check`，提示的时机在 `packages/cli/test/updates/template-notice.test.ts`。多认一个平台时在 `latest.ts` 的 `COMPARE_PATHS` 里加一条
- 改了报错文字，同步更新 [参考](/reference/create#errors) 和 [创建项目](/guide/create/#faq) 里的例子，例子要实际运行得到

## 待办

- 模板仓库地址确定后，填进 `packages/templates/src/source.ts` 的 `DEFAULT_SOURCE`，同步改 `--help` 和文档里「暂无，必填」的说明
- `@ruleo/*` 发布后，删掉 [创建项目](/guide/create/#before-publish) 里「发布之前怎么试用」一节
- 创建后自动安装依赖（`--install`，经 `context.foreground` 跑 `pnpm install`）、给已有项目加一层（读 `ruleo.config.ts` 的 `template`）还没做
