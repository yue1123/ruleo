# 检查脚本收进 CLI，用法由 skill 沉淀给 agent

- 状态：提议中
- 日期：2026-11-18

## 背景

项目里的检查工具越来越多，分散在各个共享包里：`turbo-discover`（当时是单独的包 `@ruleo/turbo-discover`）、依赖检查（`@ruleo/depcruise-config`）、lint、样式检查、Git hooks 的 `approve`。代码主要由 agent 来写，但 agent 不知道这些工具的存在，也不知道什么时候该用哪个：

- 新增一个 package.json 脚本后，没有人提醒它去跑 `turbo-discover`
- `turbo-discover` 报「需要人判断」的脚本，其实 agent 读一下脚本源码就能判断，但报告是按「人读、人改」设计的
- 改了 turbo.json 这类关键配置会被 `risky-paths` 拦下，agent 要知道这时该停下来请人确认，而不是想办法绕过去

CLAUDE.md 能写一部分，但它每次对话都整份加载，写太多会挤占上下文；而且它只在本仓库里有，使用模板生成的项目拿不到。

## 决策（提议）

分两步：

1. **检查脚本收进一个 CLI**：各共享包里的检查命令（第一个是 `turbo-discover`）以子命令的形式放进同一个 CLI（形态见 [ruleo CLI](./ruleo-cli)：`@ruleo/cli`，用 `pnpm ruleo <命令>` 调用），命令行本身就是用法的唯一来源：
   - `--help` 写清每个参数
   - 有 `--json`，给 agent 读结构化的结果
   - 报错第一行是一句完整的修改方法（与 `ConventionsError`、lefthook `fail_text` 的约定一致）
2. **用 skill 沉淀「什么时候用、按什么流程用」**：skill 不重复参数说明，参数以 `--help` 为准，避免 CLI 改了 skill 没跟上。skill 跟着 CLI 的版本发布，由 `pnpm ruleo sync` 把它放进使用方项目的 `.claude/skills/`（Claude Code 不会读 `node_modules` 里的 skill）；插件也可以附带自己的 skill

### 待定：一个 skill 还是按场景拆

| 做法                           | 好处                               | 问题                                                                         |
| ------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------- |
| 一个 skill 覆盖 CLI 的所有命令 | 只维护一份，agent 一次看到全部工具 | 描述太宽，改什么都会触发；命令一多，加载进来的内容很长，大部分和当前任务无关 |
| 每个场景一个 skill             | 触发准确，只加载当前需要的流程     | skill 数量多，要防止彼此重复或矛盾                                           |

倾向两者结合：**一个总的 skill 只做索引**（「遇到什么情况 → 用哪个命令」的一张表，指向 `--help`），**需要多步判断的流程单独成 skill**。`turbo-discover` 就属于后者，它的流程是：

1. 新增或修改了 package.json 的脚本后，运行 `pnpm ruleo turbo-discover --json`
2. 「需要人判断」的脚本：读脚本源码，看它写了哪些文件、写在 `src/` 还是产出目录、有没有调用网络，把判断写进该包 package.json 的 `turboDiscover`
3. 「建议加入」「配置可疑」的脚本：照报告的改法改 turbo.json（`--patch` 给出补丁，`git apply` 应用）；turbo.json 属于 `risky-paths`，改完停下来把清单和理由告诉用户，由用户运行 `approve`
4. 再运行 `pnpm ruleo turbo-discover --check`，确认问题都解决了

### 提议：建议和改法用 git diff 格式输出

现在的报告把改法写成「往哪个文件的 `tasks` 里加什么 JSON 片段」，要由人或 agent 自己合并进文件：已有同名任务时要逐个字段改，包级 turbo.json 不存在时还要自己新建并补上 `extends`。提议加一个参数（暂定 `--patch`），把**能确定的改法**直接输出成 git diff 格式的补丁：

- **人**：review 时看到的就是熟悉的 diff，和代码评审一样；确认后用 `git apply` 应用
- **agent**：不用自己合并 JSON，先 `git apply --check` 确认补丁能干净应用，再 `git apply`；`--check` 失败说明文件在扫描后变过，重新运行一次即可
- **新建文件**（包级 turbo.json）在 diff 里就是 `new file mode`，不用另外说明「要新建并写 extends」

用之前演示的场景（`build` 缺 outputs、`lint:fix` 开了缓存、`test` 没声明，文档站的 `build` 产出目录不同）为例，补丁是这样的：

```diff
diff --git a/turbo.json b/turbo.json
--- a/turbo.json
+++ b/turbo.json
@@ -2,9 +2,15 @@
   "$schema": "https://turborepo.dev/schema.json",
   "tasks": {
     "build": {
-      "dependsOn": ["^build"]
+      "dependsOn": ["^build"],
+      "outputs": ["dist/**"]
     },
     "lint": {},
-    "lint:fix": {}
+    "lint:fix": {
+      "cache": false
+    },
+    "test": {
+      "outputs": []
+    }
   }
 }
diff --git a/packages/docs/turbo.json b/packages/docs/turbo.json
new file mode 100644
--- /dev/null
+++ b/packages/docs/turbo.json
@@ -0,0 +1,8 @@
+{
+  "extends": ["//"],
+  "tasks": {
+    "build": {
+      "outputs": [".vitepress/dist/**"]
+    }
+  }
+}
```

补丁只放**确定的改法**（「建议加入」「配置可疑」）。「需要人判断」的脚本没有确定答案，不进补丁，仍然用文字列出要判断什么；判断写进 package.json 之后再运行一次，它对应的 turbo.json 改法（如果有）才会出现在补丁里。

实现上要注意：

- **只改动需要改的那几行**：不能把整个文件重新序列化一遍，否则缩进、键的顺序、turbo.json 里的注释（它是 JSONC）都会变，diff 里全是无关的改动。要用能保留原格式的 JSONC 编辑库（如 VS Code 用的 `jsonc-parser`），这是本包第一个运行时依赖
- **diff 由 git 生成**：改动写到临时文件，用 `git diff --no-index` 和原文件比较，路径改写成 `a/`、`b/` 加相对仓库根目录的路径，保证 `git apply` 默认就能应用
- **补丁是建议，不是自动修改**：`turbo-discover` 自己仍然不写文件。turbo.json 属于 `risky-paths`，agent 应用补丁后照常停下来请人 `approve`
- **测试**：在临时仓库里生成补丁，用 `git apply --check` 和 `git apply` 真实应用，应用后再运行 `turbo-discover --check` 应当通过；另外覆盖带注释的 turbo.json、已有同名任务、新建包级 turbo.json 三种情况

### 待办：模板里预置第三方 skill modern-web-guidance

（2026-11-25 记录）[modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) 是 Chrome、Edge、Firefox、MDN 团队维护的 skill：agent 写 HTML / CSS / 前端 JS 之前，先用它的 CLI（`pnpx modern-web-guidance@latest search` / `retrieve`）按需取回现代写法的 guide，避免照训练数据里的旧写法写。我们自己的 skill 管「怎么用本仓库的工具」，它管「业务 UI 怎么写」，两者不重叠，所以不自己写这类内容，直接引用。

- **装在哪**：装在 create 生成的项目里，不装在本仓库。它在描述里写明 Vite、ESLint、tsconfig 这类工具链任务不触发，本仓库大部分改动用不上
- **怎么装**：Claude Code 的项目级插件，模板的 `.claude/settings.json` 写 `extraKnownMarketplaces`（`GoogleChrome/modern-web-guidance`）和 `enabledPlugins`（`modern-web-guidance@googlechrome`）。用插件而不是把 SKILL.md 复制进 `.claude/skills/`：guide 每周更新，复制的版本会过时
- **浏览器支持策略**：它默认 Baseline Widely available 的特性可以直接用，其余按 guide 加降级方案，并建议在 CLAUDE.md 里写明项目的策略。模板的 CLAUDE.md 要按 [浏览器档位](./browser-tiers) 各写一行：兼容档（Chrome 69+）比 Baseline 的范围窄得多，不写的话 agent 会用上 Chrome 69 没有的特性
- **要验证的**：每次调用都是 `pnpx …@latest`，需要联网，首次会弹权限确认；落地前确认在国内网络下能正常用，以及要不要在模板里放行这一条命令

## 原因

**为什么先收进 CLI 再写 skill**：skill 是说明，CLI 是能力。如果先写 skill，skill 里就得解释每个包的命令装在哪、怎么调用；工具分散时，说明会比工具本身变得更快。先统一入口，skill 只需要讲流程。

**为什么 skill 不重复参数说明**：参数写两份，迟早有一份过时，而 agent 分不清哪份是对的。`--help` 和 CLI 一起测试、一起发布，是可靠的来源。

**为什么不只写在 CLAUDE.md**：CLAUDE.md 每次对话都会整份加载，适合放所有任务都要遵守的约定；只在特定场景才用到的流程放进 skill，用到时才加载。而且 CLAUDE.md 不随包发布，使用方项目拿不到。

## 代价与约束

- 要防止 skill 和 CLI 脱节：加一个测试，检查 skill 里提到的每个子命令和参数在 CLI 里确实存在（做法类似 `@ruleo/depcruise-config` 的 `rule-names.test.ts`）
- skill 只对支持 skill 的 agent 有效；对其他 agent 起作用的仍然是 lefthook 和 `pnpm verify` 这些硬规则，skill 是补充，不能替代它们
- CLI 的形态（包名、命令怎么组织、插件机制、和 create 的关系）已经在 [ruleo CLI](./ruleo-cli) 里定下，这篇随它实现后改为「已采纳」并补上具体文件

### 开工前要先做的事

2026-12-13：下面两项都做完了，`turbo-discover` 也已经迁进 `@ruleo/cli`。

- `turbo-discover` 的人工判断支持写原因（如 `{ "category": "side-effect", "reason": "写入 src/api/generated" }`），agent 写进去的判断，人 review 时能看到理由
- 修正 `turbo-discover` 输出里的两处措辞，agent 会直接读这些文字：
  - 有建议时第一行仍然写「没有发现问题」
  - 命令行写了 `--outDir` 时，依据仍然写「按默认值推断」

## 进展（2026-12-13）

第 1 步做了一部分，这篇仍然是「提议中」，等 skill 落地再改为「已采纳」：

- `turbo-discover` 和 `pnpm verify` 的各项检查已经收进 `@ruleo/cli`：`pnpm ruleo turbo-discover`、`pnpm ruleo check`，都有 `--help`、`--json`，报错第一行是改法
- `--patch` 按上面的提议实现了：`pnpm ruleo turbo-discover --patch` 输出对 turbo.json 的改法，测试里用 `git apply` 真实应用。和提议不一样的一处：没有用 JSONC 编辑库改文件（它的格式化会把改动处前后的行一起重排），只用它找位置，文字自己拼。见 [ruleo CLI 的修订](./ruleo-cli#revision-ruleo)
- 第 2 步（skill、`pnpm ruleo sync`）还没开始

## 进展（2026-12-15）

第 2 步的 `pnpm ruleo sync` 不再单独做，由 `pnpm ruleo ai` 取代：它把团队仓库里的 rules、skills 和 MCP 写进各个 AI 工具（`.claude/skills/` 是其中之一），见 [ruleo CLI 的修订](./ruleo-cli#revision-ai)。CLI 自己附带的 skill 以后作为 `ai` 的另一个来源加进来；skill 本身还没写，这篇仍然是「提议中」。

## 进展（2026-12-25） {#progress-skill}

skill 写好了：`skills/ruleo/`，只讲命令怎么用。在这之前的 `ruleo-project` 写的是项目的分层、报错怎么改、哪些问题工具查不到，偏离了这篇定的范围，由它取代；那些内容的去处见 [TODO：路由约定抽成团队技能](/todo#routing-skill)。

- **一个 skill，每个命令一篇说明**：`SKILL.md` 是索引（什么情况 → 哪个命令 → 看哪篇），流程、例子和注意事项按命令放在 `references/`，用到哪个才加载哪个。这样既不用拆成很多互相重复的 skill，加载的内容也不长。生成器写得最细，分成怎么用（`generate.md`）和怎么写（`generators.md`）两篇
- **末尾附其他共享包的索引**：每个包一行，写管什么、在项目里的位置、对应哪条检查，细节指到包自己的 README。只指路，不写规则和代码约定，免得又偏成项目的注意事项
- **防止脱节的测试**：`packages/cli/test/skill.test.ts` 检查 skill 里写的命令、子命令、参数都存在，CLI 的每条命令、每个给项目用的共享包也都在 skill 里提到
- **还没做的**：随 `@ruleo/cli` 发布、由 `ai` 放进使用方项目。做完这一步再改为「已采纳」
