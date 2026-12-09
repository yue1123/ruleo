# @ruleo/create

`create-ruleo`：从模板仓库创建项目，沿用 `@ruleo/*` 的统一规范（TS、lint、样式检查、依赖检查、Git hooks、测试）。为什么这样设计，见文档站的「架构决策 → 创建项目」（源文件 [`docs/design/decisions/create.md`](../../docs/design/decisions/create.md)）。

## 使用

```sh
pnpm create @ruleo my-app --template vue-app --source <模板仓库>
```

没写目录或模板时会在终端里询问；非交互环境（CI、agent）必须写全。

| 参数             | 作用                                                                      |
| ---------------- | ------------------------------------------------------------------------- |
| 目录             | 项目目录，目录名就是 `package.json` 的 `name`；目录必须不存在或为空       |
| `-t, --template` | 模板名                                                                    |
| `--source`       | 模板仓库：git 地址，或本地目录（调试模板用，不写 `--ref` 时直接读工作区） |
| `--ref`          | 分支、tag 或 commit，默认 `main`                                          |

模板仓库用 `git` 拉取，本机已有的 SSH key / git 凭据直接生效，私有仓库不用另配 token。读本地目录的工作区时跳过 `.gitignore` 忽略的文件。目标目录不在任何 git 仓库里时会执行 `git init`。

质量工具由模板决定，创建时不能关掉；要调整某条规则，在生成的配置文件里用共享包的 `rules` 选项。

## 模板仓库的结构

```
templates.json        { "schemaVersion": 1, "templates": { "<模板>": { "description": "...", "layers": ["base", ...] } } }
layers/<层>/          几个模板共用的文件
templates/<模板>/     这个模板独有的文件，最后叠加
```

- `package.json`（包括子目录里的）在多个层里出现时深合并：对象逐个键合并，数组合并去重，同一个键写了不同的值时报错
- 其他文件只能出现在一处，重复时报错；只差大小写的路径、一处是文件另一处是同名目录，也报错
- 根目录 `package.json` 的 `name` 改成项目名，依赖按字母排序
