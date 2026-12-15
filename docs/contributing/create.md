# 维护 create-ruleo

本页写给修改 `packages/create` 的人。模板本身不在这个仓库里，改模板见 [维护模板仓库](/guide/create/templates)。

## 目录结构

```
packages/create/
├── src/
│   ├── cli.ts        # 命令行：解析参数、交互询问、打印结果
│   ├── source.ts     # 拉取模板仓库：git fetch，或直接读本地工作区（按 .gitignore 筛）；DEFAULT_SOURCE、DEFAULT_REF
│   ├── manifest.ts   # 读取并校验 templates.json
│   ├── compose.ts    # 按层组合文件：package.json 深合并，其他文件重复、只差大小写、文件和目录同名时报错
│   ├── generate.ts   # 检查目标目录、写入、改 name、排序依赖、git init
│   ├── git.ts        # 运行 git：去掉 GIT_DIR 等变量，不受外层仓库影响
│   ├── errors.ts     # CreateError
│   ├── json.ts       # isRecord
│   └── index.ts      # 对外导出
└── test/
    ├── helpers.ts           # 临时模板仓库、真实运行 CLI
    ├── manifest.test.ts     # 清单校验
    ├── compose.test.ts      # 组合规则
    ├── generate.test.ts     # 写入前的检查（没装 git）
    └── cli.test.ts          # 端到端：在临时 git 仓库里真实运行 CLI
```

## 几条设计约束

**CLI 只管流程，不管内容。** 模板文件、依赖版本都在模板仓库里，不要把模板文件加进本仓库，也不要在 CLI 里改写模板的内容（除了根目录 `package.json` 的 `name` 和依赖排序）。这样改模板不需要发 CLI。

**不加关闭质量工具的开关。** 用哪些工具由模板的 `layers` 决定。将来要加创建选项，只加业务上的选择（路由、状态管理、CSS 方案），实现方式是在 `templates.json` 里为模板声明可选的层。原因见 [架构决策：创建项目](/design/decisions/create)。

`ruleo generate` 的生成器也放在模板仓库里（根目录的 `generators.json`），由 `@ruleo/cli` 读取，这个包不管；它复用这里导出的 `fetchSource`、`listTemplateFiles`、`PathRegistry`，改它们时也要跑 `@ruleo/cli` 的测试。

**冲突时报错，不覆盖。** 组合规则只有「`package.json` 深合并」和「其他文件不能重复」两条。想加新的合并规则（比如合并别的 JSON 文件）时，先想清楚注释怎么办：`.vscode/*.json`、`.oxlintrc.json` 都是带注释的 JSONC，解析再序列化会丢掉注释。

**报错第一行是一句完整的修改方法。** 用 `CreateError`，CLI 只打印 `message`，不打印堆栈。

**git 子进程统一经过 `src/git.ts`。** 失败就要报错的用 `runGitOrThrow`（报错第一行传进去，后面附上 git 的原始报错），判断是否在仓库里用 `isInsideWorkTree`。底层的 `runGit` 去掉 `GIT_DIR`、`GIT_WORK_TREE` 等变量：在 git hook 里运行时这些变量指向外层仓库，继承下来会让 `git init`、`git checkout` 改到外层项目。传给 git 的地址和 ref 放在 `--` 之后，以 `-` 开头的值不会被当成选项。

**用 git 之前不写任何文件。** 写完文件还要 `git init`，所以 `generate` 在写入之前先确认 git 可用；否则没装 git 时会留下写了一半的目录，照报错装好 git 再运行又撞上「不是空目录」。

**读本地工作区和按 git 拉取的结果要一致。** 本地目录在 git 仓库里时用 `git ls-files -co --exclude-standard` 列文件，跳过 `.gitignore` 忽略的文件（`.env.local` 之类的本地密钥、构建产物）。

**用 git 拉取，不下载 tarball。** 私有仓库直接用开发者已有的 git 凭据。拉取用 `git init` + `git fetch --depth 1` + `checkout FETCH_HEAD`，ref 才能是 commit。

## 测试

`pnpm --filter @ruleo/create test`，随 `pnpm verify` 运行。

- 改组合规则：先在 `compose.test.ts` 加用例
- 改清单格式：同时改 `manifest.test.ts`；结构有不兼容的变化时，`SCHEMA_VERSION` 加一
- 改命令行行为、报错文字：`cli.test.ts` 在临时 git 仓库里真实运行 CLI，非交互模式（stdin 不是终端）。交互询问的部分没有自动测试，改了要在终端里手动试一遍
- 改了报错文字，同步更新 [create-ruleo 参考](/reference/create#errors) 和 [创建项目](/guide/create/#faq) 里的例子，例子要实际运行得到

## 待办

- 模板仓库地址确定后，填进 `src/source.ts` 的 `DEFAULT_SOURCE`，同步改 `--help` 和文档里「暂无，必填」的说明
- `@ruleo/*` 发布后，删掉 [创建项目](/guide/create/#before-publish) 里「发布之前怎么试用」一节
