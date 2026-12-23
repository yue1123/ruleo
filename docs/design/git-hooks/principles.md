# 设计理念

使用时不需要读这篇。想理解某个行为为什么是这样、或者准备修改规则时再读。

## 原则

### 本地只查增量，完整检查交给 CI {#incremental}

提交很频繁，hooks 必须快，所以本地只看这次提交的增量，完整的检查放到远端的 CI 流水线里跑。`git push` 时也不跑这些检查，只有一条几十毫秒的 `linear-history`，看要推送的提交里有没有合并提交。具体查什么、不查什么，见 [工作原理](./how-it-works#incremental)。

### 能修就直接修，修不了就说下一步怎么做 {#fix-or-tell}

lint 和格式化都带 `--fix`，修好的结果自动加回暂存区（`stage_fixed`）。剩下修不了的，每条规则都写了 `fail_text`，写的是下一步执行什么，不复述问题：

> pnpm-lock.yaml 与 package.json 不一致：运行 pnpm install 后 git add pnpm-lock.yaml

不管是人还是 agent，看到具体的命令都比看一串报错更容易一次修对。

### 一份输出，同时适配终端、Git 客户端和 agent {#output}

hooks 的输出会出现在三个地方，要求各不相同：

| 在哪里看到                  | 限制                                         |
| --------------------------- | -------------------------------------------- |
| 终端                        | 无                                           |
| VS Code 等 Git 客户端的弹窗 | 只显示错误输出的第一个非空行                 |
| agent 读到的命令结果        | 颜色码和「哪些规则通过了」的汇总只会占上下文 |

<figure class="gh-fig">
<div class="gh-cols">
<div class="gh-term"><div class="gh-term-title">终端</div><div class="gh-term-body">不要提交本地环境变量文件或构建产物：.env.local<br>exit status 1<br>🥊 forbidden-files: 不要提交本地环境变量文件（.env.local、.env.*.local）或构建产物：用 git restore --staged &lt;文件&gt; 移出暂存区，必要时补充 .gitignore (0.00 seconds)</div></div>
<div class="gh-term"><div class="gh-term-title">VS Code 的弹窗（示意）</div><div class="gh-term-body gh-term-plain"><div class="gh-dialog"><div class="gh-dialog-title">Git</div><div>不要提交本地环境变量文件或构建产物：.env.local</div><div class="gh-dialog-btns"><span class="gh-btn gh-btn-primary">显示命令输出</span><span class="gh-btn">取消</span></div></div></div></div>
<div class="gh-term"><div class="gh-term-title">agent 读到的命令结果</div><div class="gh-term-body">不要提交本地环境变量文件或构建产物：.env.local<br>exit status 1<br>🥊 forbidden-files: 不要提交本地环境变量文件（.env.local、.env.*.local）或构建产物：用 git restore --staged &lt;文件&gt; 移出暂存区，必要时补充 .gitignore (0.00 seconds)</div></div>
</div>
<figcaption>提交了 <code>.env.local</code> 时，同一份输出在三个地方的样子</figcaption>
</figure>

lefthook 默认输出的第一行是带颜色码的标题框，弹窗里看到的就是乱码。所以：

- 入口设置 `output: [failure]`：全部通过时什么都不输出；失败时只输出失败的那条规则。summary 也不输出，否则 commit-msg 失败时，前面已经通过的 pre-commit 的 summary 会占掉弹窗的第一行
- 每个脚本失败时，第一行都是一句完整的说明，如「不要提交本地环境变量文件或构建产物：.env.local」。调用 lint 工具时，也先打印一行说明再打印工具的原始输出
- 非终端环境下 lefthook 本来就不输出颜色码，所以不需要再给 agent 单独准备一份配置

代价是通过的规则的输出也看不到了，比如人提交时 `risky-paths` 的提示。需要时设置 `LEFTHOOK_OUTPUT` 查看，见 [配置与定制](/guide/git-hooks/configuration#output)。

### 不往提示词里注入说明 {#no-prompt}

规则的 `fail_text` 就是给 agent 的说明，CLAUDE.md 之类的文件里不用再写一遍。原因见 [与 AI agent 协作](/guide/git-hooks/ai-agents#no-prompt)。

### 按路径判断用 glob，按内容判断交给 lint {#glob-vs-lint}

hook 不应该重新实现一套 lint。分工是：

| 要判断什么                                      | 放在哪里                                    | 例子                                           |
| ----------------------------------------------- | ------------------------------------------- | ---------------------------------------------- |
| 文件路径                                        | lefthook 的 `glob`                          | 禁止提交 `.env.local`、`dist/`；关键配置的路径 |
| 代码内容                                        | ESLint / oxlint 规则                        | 测试里残留的 `.only`、`eslint-disable`         |
| lint 查不到、但有判定逻辑的（提交信息、依赖等） | `src/scripts/<规则名>.sh`，yml 只负责调用它 | 提交信息格式、lockfile 是否同步、受影响的包    |

代码内容交给 lint 的好处是：编辑器里写代码时就能看到，pre-commit 和 CI 的完整检查都会跑，不用在 hook 里再维护一套正则。

例如测试里残留的 `.only`：它会让同一文件里其他用例被跳过，CI 显示「通过」其实只跑了一部分。它由 lint 规则 `vitest/no-focused-tests` 检查。

同样交给 lint 的还有「压掉检查」的写法。这些写法都要求写明原因，review 时才看得出是不是在绕过检查：

- `eslint-disable` 必须点名规则，并用 `-- 原因` 写明为什么；不写 `oxlint-disable`（oxlint 也认 `eslint-disable`，统一写法才查得到原因）
- `@ts-ignore` 要写原因，`@ts-nocheck` 不允许
- 测试不能 `.skip` / `xit`，覆盖率的 ignore 注释不允许

这些 lint 规则不在本包里，由你项目的 lint 配置提供。搭配 `@ruleo/eslint-config` 使用时已经全部包含，见 [ESLint：处理 lint 报错](/guide/eslint/fixing#disable)。

### 装了哪个工具就跑哪个，但不静默失效 {#installed-tools}

共享配置要给不同项目用：有的只用 ESLint，有的不用 Prettier。所以 lint、格式化、密钥扫描都按「装了才跑」处理。它们在本包里都是可选的 peer 依赖（见 [快速开始](/guide/git-hooks/setup#install)）。

但「没装就跳过」很危险：agent 的环境如果忘了 `pnpm install`，所有检查都会静默跳过，它自己也不会察觉。所以分三种情况：

| 情况                                                     | 处理                     |
| -------------------------------------------------------- | ------------------------ |
| 已安装                                                   | 正常执行                 |
| 没装，但根 `package.json` 里声明了它、或存在它的配置文件 | 报错：多半是忘了安装依赖 |
| 没装，也没有使用迹象                                     | 跳过                     |

### 一条规则一个文件 {#one-file}

- 每个规则文件开头写清楚做什么、依赖什么，读一个文件就理解一条规则
- 新增或删除规则只动这个文件和入口里的一行
- 文件名同时是 job 名和 tag，使用方可以按 tag 关掉不需要的规则
- 文件按挂在哪个 hook 放在同名目录（`src/pre-commit/`），一眼看出它什么时候运行

### 规则和 lint 配置一样只写一份 {#single-source}

hooks 做成 npm 包，和 `@ruleo/eslint-config`、`@ruleo/ts-config` 的做法一致：规则只在包里维护一份，各个项目的 `lefthook.yml` 只引用它，再加项目自己特有的配置。规则有改进时，项目升级包版本就能拿到，不用在每个项目里各改一遍。

## 技术选型

### 为什么用 lefthook {#why-lefthook}

常见的组合是 husky + lint-staged。lefthook 一个工具就管了 hooks 和「只处理暂存文件」两件事：

- YAML 配置支持 `extends` 合并，适合做成共享包，使用方只写一行引用
- Go 写的单个二进制，启动快，不额外占一个 Node 进程
- 内置 `stage_fixed`、`glob`、`tags`、`fail_text`，自动修复后重新暂存、按路径筛文件、按 tag 关闭、失败时的说明都不用自己实现

### 为什么判定逻辑用 sh 而不是 Node {#why-sh}

有判定逻辑的规则写成 POSIX sh 脚本：

- git 和 lefthook 本来就用 sh 执行 hook（Windows 上是 Git for Windows 自带的 sh），不引入额外的兼容风险
- 没有 Node 的启动开销，每次提交要跑十几条规则时差别明显
- 脚本可以写注释、脱离 lefthook 单独运行和测试

为什么不直接写在 yml 的 `run` 里：多行管道和转义写在 YAML 字符串里难读；而且 git 没传某个参数时，lefthook 的参数模板（如 `{2}`）会原样保留字面量，而不是替换成空串，在脚本里用普通的 `$1` 就没有这个问题。只调用一个工具的规则（`lockfile`）保持内联，包一层脚本只会多一次跳转。

其他选型的原因写在对应的规则里：[为什么用 secretlint 而不是 gitleaks](/reference/git-hooks/rules#secrets)、[为什么不用 commitlint](/reference/git-hooks/rules#why-not-commitlint)。按时间记录的选型和修订过程见 [架构决策：Git hooks](/design/decisions/git-hooks)。
