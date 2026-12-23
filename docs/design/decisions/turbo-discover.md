# turbo 配置：用发现程序按脚本实际做的事给建议，不生成 turbo.json

- 状态：试验中
- 日期：2026-11-18（2026-12-13 修订：迁进 `@ruleo/cli`）

## 背景

模板里的 `turbo.json` 是手写的，只覆盖模板自带的几个命令。项目开发下去，脚本从 10 个涨到 20 个，新增的脚本要不要进 turbo、怎么配，取决于写脚本的人懂不懂 turbo。常见的情况有这几种：

| 情况                                  | 结果                                                                          | 能不能发现           |
| ------------------------------------- | ----------------------------------------------------------------------------- | -------------------- |
| 没写进 turbo.json                     | `turbo run xxx` 直接报 `Could not find task`，开发者改用 `pnpm --filter` 绕开 | 能，报错很明显       |
| 照抄写成 `"xxx": {}`                  | 默认开缓存、`outputs` 为空：产出文件的任务命中缓存后文件不会恢复              | 不能，不报错         |
| 有副作用的任务开了缓存                | 自动修复、代码生成、部署命中缓存后整个任务被跳过                              | 不能，不报错         |
| 常驻任务（dev server）没写 persistent | turbo 把它当成会结束的任务                                                    | 依赖它的任务才会暴露 |

真正的风险在「写进去了但写错」，而且不报错。turbo 本身也帮不上：`turbo.json` 不能继承 npm 包（`extends` 只能写 `["//"]`），不支持 JS 配置和任务名通配，没法像 ESLint 配置那样由共享包提供。

## 决策

新建 `packages/turbo-discover`（`@ruleo/turbo-discover`），提供命令 `turbo-discover`（现在是 `@ruleo/cli` 的内置插件，命令 `pnpm ruleo turbo-discover`，见 [修订](#revision-cli)）：

1. **数据从 turbo 拿，不自己解析 turbo.json**：`turbo query` 列出所有包，`turbo run <脚本名…> --dry=json` 给出每个包**最终生效**的配置（包级 turbo.json 的覆盖已经合并好）。没声明的任务名会让 dry run 整体报错，按已知的脚本名逐个和报错比对（turbo 在非终端里按 80 列折行，长任务名会被切开，所以不从报错里截取），去掉这些名字再试一次；还失败就报错退出，不当成「全部没声明」
2. **按命令判断每个脚本属于哪一类**：脚本按 `&&` / `;` / `|` 拆成几段，每段查工具识别表（`src/tools.ts`），按最严格的那段合并。类别：检查（缓存）、构建（缓存 + outputs）、常驻（`cache: false, persistent: true`）、有副作用（`cache: false`）、看不出来（要人判断）、不归 turbo 管（`turbo run` / `pnpm --filter` 这类入口、生命周期脚本）
   - `pnpm xxx` 调用本包脚本时展开判断；带了转发的参数（`pnpm build --watch`）时看不出来
   - 子命令前面的参数：常见的带值参数（`--mode`、`--config` 等）跳过它的值，不认识的参数后面跟着词时分不清是值还是子命令，看不出来
   - tsc / vue-tsc 用工具自己的 `--showConfig` 读合并 extends 之后的 `noEmit` / `outDir`
   - 构建工具的产出目录按默认值推断（vite 的 `dist`、vitepress 的 `.vitepress/dist`），命令行写了 `--outDir` 时以命令行为准
3. **和实际配置对照，给出三类结论和可以直接复制的改法**：建议加入、配置可疑、需要人判断
   - 同名脚本性质不同时（turbo 的任务配置按名字对所有包生效）：根目录 turbo.json 写多数包需要的配置，其余包在自己的 turbo.json 里用 `extends: ["//"]` 覆盖
4. **人工判断写在各包 package.json 的 `turboDiscover` 字段**：`scripts` 按脚本名、`tools` 按工具名（写在根目录时作用于所有包）
5. **`--check` 只在「配置可疑」时失败**，接进根目录 `pnpm verify`（`//#turbo:check` 任务，不缓存）。「建议加入」「需要人判断」不失败：脚本不进 turbo 只是少了缓存，不会出错

## 原因

**为什么不生成 turbo.json**：生成要靠命名约定（`check:*` 缓存、`deploy:*` 不缓存）决定配置，约束太强；生成的文件和手改的内容也会冲突。报告 + 改法只给建议，turbo.json 仍然是唯一的事实来源。改 turbo.json 本来就会被 lefthook 的 `risky-paths` 拦下，交给人确认更合适。

**为什么按命令判断而不是让人填表**：开发者不需要先知道「新增脚本要去改 turbo.json」，跑一次就知道。认识的工具（vite、tsc、eslint、vitest……）占脚本的绝大多数，只有自定义脚本需要人判断一次，判断结果写进 package.json 后就不再出现。

**为什么人工判断放 package.json 而不是 turbo.json**：turbo.json 的 schema 不允许多余的字段。放在脚本所在的 package.json 里，判断和脚本挨在一起，改脚本的人能看到。

**为什么不测耗时**：「值不值得缓存」只按任务性质判断。测耗时要把任务真的跑一遍，扫描会从 1～2 秒变成几分钟，没法放进 verify。

## 代价与约束

- 产出目录按工具默认值推断：vite.config 里改过 `build.outDir`、tsdown.config 里改过 `outDir` 时推断不准，报告的依据里会写明是按默认值推断的
- shell 写法只认常见的：命令替换、子 shell 直接归为「看不出来」
- 依赖 turbo 的 `query` 和 `--dry=json` 输出格式，升级 turbo 后看 `test/discover.test.ts` 是否还通过
- 新工具在 `src/tools.ts` 的 `TOOLS` 里加一条，并在 `test/tools.test.ts` 里加用例；工具认得越多，需要人判断的越少

## 后续

用 skill 让 agent 在新增脚本后按流程使用它，见 [CLI 与 skill](./cli-skills)。

## 修订：迁进 @ruleo/cli（2026-12-13） {#revision-cli}

`turbo-discover` 收进了统一的 CLI（[ruleo CLI](./ruleo-cli)），成为 `@ruleo/cli` 的内置插件，`packages/turbo-discover` 和 `@ruleo/turbo-discover` 这个包删除。上文的判断方法没有变，变的是：

| 原来                                    | 现在                                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 命令 `turbo-discover`                   | `pnpm ruleo turbo-discover`，参数 `--check`、`--verbose`、`--json` 不变                          |
| 代码在 `packages/turbo-discover/src/`   | `packages/cli/src/plugins/turbo-discover/`，测试在 `packages/cli/test/turbo-discover/`           |
| `--json` 整份就是发现结果               | 内核统一的形状，发现结果在 `items[0].data` 里                                                    |
| 只能单独运行                            | 同一套判断也是 `pnpm ruleo check turbo`，`pnpm ruleo check` 里会跑（只有「配置可疑」算发现问题） |
| 改法是「往 tasks 里加什么」的 JSON 片段 | 另有 `--patch`：把对 turbo.json 的改法输出成 git diff，`git apply` 就能应用                      |
| 人工判断只能写类别                      | 可以写成对象带上原因：`{ "category": "side-effect", "reason": "写入 src/generated/" }`           |

顺带改了两处措辞（agent 会直接读这些文字）：

- 没有配置可疑的、但有建议加入或需要人判断的脚本时，第一行不再写「没有发现问题」，而是说出各有几个
- 命令行写了 `--outDir` 这类参数时，依据写「产出目录是命令行的 --outDir 指定的」，不再写「按默认值推断」

「代价与约束」里的文件路径相应变成 `packages/cli/src/plugins/turbo-discover/tools.ts` 和 `packages/cli/test/turbo-discover/`。
