# @ruleo/templates

读取和组合模板的代码，模板本身在 [ruleo-templates](https://github.com/yue1123/ruleo-templates) 仓库。模板仓库的读取和组合：拉取模板仓库（git 或本地工作区）、读 `templates.json`、按层组合、写入新项目并记下来源、`git init`。给 `ruleo create`（`pnpm create @ruleo`）和 `ruleo generate` 用，自己没有命令行。为什么这样设计，见文档站的「架构决策 → 创建项目」（源文件 [`docs/design/decisions/create.md`](https://github.com/yue1123/ruleo/blob/main/docs/design/decisions/create.md)），维护说明见 [`docs/contributing/create.md`](https://github.com/yue1123/ruleo/blob/main/docs/contributing/create.md)。

| 导出                                                                    | 做什么                                                                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `fetchSource(source, ref, { signal, cwd })`                             | 拉取模板仓库，返回临时目录、要读的文件、给人看的说明和 `origin`（地址、ref、提交）；用完 `cleanup()`         |
| `planUpgrade`、`holdStarters`、`applyUpgrade`                           | 升级：算出改动、去掉项目动过的起始代码、写进文件                                                             |
| `registerConflicts`、`openConflicts`、`conflictedFiles`                 | 冲突登记成 git 的合并冲突，再读回还没处理完的                                                                |
| `checkSource(source, { from, ref, cwd, … })`                            | 模板仓库的 ref 现在在哪个提交、和 `from` 对比的网页；只问远端，不下载                                        |
| `chooseSource(given, { configured, recorded, cwd, root })`              | 从哪个模板仓库拉取：命令行、配置、项目里记下的、默认仓库，每处的 ref 只配自己的地址；create 和 generate 共用 |
| `readManifest(directory)`                                               | 读取并校验 `templates.json`                                                                                  |
| `generate({ templateRoot, template, targetDirectory, cwd, origin, … })` | 组合、写入、改 `name`、把来源写进 `ruleo.config.ts`、`git init`                                              |
| `validateProjectName`、`checkTargetDirectory`、`assertGitAvailable`     | 拉取之前就能做的检查                                                                                         |
| `writeNewDirectory(directory, files, cwd)`                              | 把一组文件写进新目录并 `git init`，`generate` 和 `ruleo templates init` 共用                                 |
| `composeTemplate`、`listTemplateFiles`、`PathRegistry`                  | 组合和列文件的底层函数，`ruleo generate` 也用                                                                |

报错都是 `TemplateError`，第一行是一句完整的修改方法。

## 模板仓库的结构

```
templates.json        { "schemaVersion": 1, "templates": { "<模板>": { "description": "...", "layers": ["base", ...] } } }
layers/<层>/          几个模板共用的文件
templates/<模板>/     这个模板独有的文件，最后叠加
```

- `package.json`（包括子目录里的）在多个层里出现时深合并：对象逐个键合并，数组合并去重，同一个键写了不同的值时报错
- 其他文件只能出现在一处，重复时报错；只差大小写的路径、一处是文件另一处是同名目录，也报错
- 根目录 `package.json` 的 `name` 改成项目名，依赖按字母排序
