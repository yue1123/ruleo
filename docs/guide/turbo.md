# Monorepo：turbo-discover

项目拆成多个包、用 Turborepo 跑任务之后，根目录的 `turbo.json` 要自己手写：它不能像别的工具那样从共享包继承。`pnpm ruleo turbo-discover`（[ruleo](/cli/usage) 的一个命令，来自 `@ruleo/cli`）检查手写的对不对，并给出改法和可以直接应用的补丁。

::: tip 用模板创建的项目已经配好了
`create-ruleo` 生成的项目带着 `turbo.json`，`pnpm verify` 也已经用它跑，见 [认识生成的项目](./project#turbo)。平时只要在新增或改了脚本之后看 [跑一次，读报告](#results)。[配置文件放哪里](#layout) 和 [接入](#setup) 是给已有的 monorepo 看的。
:::

## 配置文件放哪里 {#layout}

从单包变成 monorepo，每份薄配置的内容不变，位置分成两处：全仓库共用的留在根目录，其余的每个包各写一份。

```mermaid
---
config:
  treeView:
    showIcons: true
    defaultIconPack: tabler
    extensionIcons:
      .ts: file-type-ts
      .json: json
      .yml: file-settings
      .yaml: file-settings
---
treeView-beta
my-repo/
├── apps/
│   └── web/ ## 每个应用
│       ├── tsconfig.json
│       ├── tsconfig.node.json
│       ├── eslint.config.ts
│       ├── stylelint.config.ts ## 有样式文件的包才要
│       ├── .dependency-cruiser.ts ## 只有应用要
│       ├── vite.config.ts ## 只有应用要
│       └── package.json ## typecheck、lint、lint:style、depcheck 脚本
├── packages/
│   └── utils/ ## 每个库
│       ├── tsconfig.json
│       ├── tsconfig.node.json
│       ├── eslint.config.ts
│       └── package.json ## typecheck、lint 脚本
├── .oxlintrc.json ## 全仓库一份
├── lefthook.yml
├── .prettierrc ## 另有 .prettierignore
├── .vscode/
├── .gitignore
├── pnpm-workspace.yaml
├── turbo.json ## 某个包和它不一样时，包里才另写一份
└── package.json ## prepare、format、verify 脚本
```

每份配置怎么写，见 [接入已有项目](./existing-project)。另外有四处容易漏：

- **各包的脚本名保持一致**：turbo 按脚本名找任务，某个包没有 `typecheck`、`lint`、`test` 脚本时直接跳过，不报错
- **根目录也要装 eslint、stylelint 和 `@ruleo/eslint-config`**（`pnpm add -Dw`）：Git hooks 只从根目录的 `node_modules/.bin` 找工具；根目录的 `.oxlintrc.json` 引用的是根目录 `node_modules` 里的 `@ruleo/eslint-config`，没装时 oxlint 报找不到配置文件
- **忽略 `.turbo`**：`.gitignore`、`.prettierignore` 里加 `.turbo`，`.oxlintrc.json` 的 `ignorePatterns` 里加 `**/.turbo`
- **编辑器**：`.vscode/settings.json` 里加 `eslint.workingDirectories`，见 [编辑器设置](./editor#settings)

## turbo.json 写错了不会报错 {#why}

下面这份手写的 `turbo.json`，`build` 漏了 `outputs`：

```json{3}
{
  "tasks": {
    "build": { "dependsOn": ["^build"] },
    "dev": { "cache": false, "persistent": true },
    "lint": {}
  }
}
```

第一次 `turbo run build` 一切正常。之后在没有 `dist/` 的地方再跑（刚 clone 的仓库、共用缓存的 CI），命中缓存，任务被跳过，`dist/` 也不会从缓存里取回来。全程没有报错。

同样不报错的还有两种：自动修复、部署这类任务开着缓存，命中后被整个跳过；dev server 没写 `persistent: true`。

`turbo-discover` 按命令判断每个脚本做什么，再和 `turbo.json` 对照：

```mermaid
flowchart LR
  s["各包的脚本<br/>vite build、eslint .、node gen.ts"] --> c["按命令判断<br/>每个脚本做什么"]
  c --> t["和 turbo.json 里<br/>生效的配置对照"]
  t --> bad["配置可疑<br/>写进去了，但配错"]
  t --> add["建议加入<br/>值得缓存，但没写"]
  c --> ask["需要人判断<br/>看不出它做什么"]
  class bad ghBad
```

::: info 为什么只给建议，不直接生成 turbo.json
要生成，就得规定脚本怎么命名（比如 `check:*` 才缓存），约束太强；生成的文件还会和你手改的内容冲突。所以它只读不写，`turbo.json` 始终由你来改。详见 [架构决策：turbo 配置](/design/decisions/turbo-discover)。
:::

## 接入 {#setup}

装在仓库根目录，需要 `turbo` ≥ 2.11：

```sh
pnpm add -Dw @ruleo/cli
```

在根目录的 `package.json` 里加一个脚本，并把它加进 `verify` 的任务列表：

```json
{
  "scripts": {
    "turbo:check": "ruleo turbo-discover --check",
    "verify": "turbo run typecheck lint lint:style depcheck test turbo:check --continue --output-logs=errors-only"
  }
}
```

- `turbo:check` 是根目录自己的脚本，要在 `turbo.json` 的 `tasks` 里加一行 `"//#turbo:check": { "cache": false }`，`turbo run` 才找得到它
- `verify` 里的其他任务写各包实际有的脚本名，每个都要在 `turbo.json` 里声明
- 应用直接放在仓库根目录时，它的每个脚本都要写成 `//#脚本名`，如 `"//#typecheck"`。没声明的 turbo 不跑，提交时的 [类型检查](/reference/git-hooks/rules#typecheck) 也会跳过根目录的文件。完整的写法见 [生成的项目里那一份](./project#turbo)

::: details 一份能直接用的 turbo.json

```json
{
  "tasks": {
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**"] },
    "dev": { "cache": false, "persistent": true },
    "transit": { "dependsOn": ["^transit"] },
    "typecheck": { "dependsOn": ["transit"], "outputs": [] },
    "lint": { "dependsOn": ["transit"], "outputs": [] },
    "lint:style": { "outputs": [] },
    "depcheck": { "dependsOn": ["transit"], "outputs": [] },
    "test": { "dependsOn": ["transit"], "outputs": [] },
    "//#turbo:check": { "cache": false }
  }
}
```

适合应用和库都放在子目录里的仓库。之后新增脚本，跑 `pnpm ruleo turbo-discover` 看要不要加。

`transit` 不对应任何脚本，只是让任务的缓存跟着依赖的包变：应用直接引用 workspace 包的源码（`exports` 指向 `src/`，不预先构建）时，turbo 默认只看应用自己的文件，改了包里的源码，应用的类型检查、lint、测试照样命中缓存，给出旧的结果。`dependsOn: ["transit"]`（`transit` 自己又依赖 `^transit`）把每个依赖包的文件算进缓存的 key，包一改就重新跑。做法来自 turbo 文档的 [Dependent tasks that can be run in parallel](https://turborepo.dev/docs/crafting-your-repository/configuring-tasks#dependent-tasks-that-can-be-run-in-parallel)。

:::

## 跑一次，读报告 {#results}

**新增或改了 `package.json` 里的脚本之后**跑一次：

```sh
pnpm ruleo turbo-discover
```

对 [前面](#why) 那份漏了 `outputs` 的 `turbo.json`，报告是这样的（仓库里只有 `apps/web` 一个包；根目录也算一个包，一共 6 个脚本）：

```
✓ turbo-discover（turbo-discover）
turbo 配置里有 1 个脚本的配置和它实际做的事对不上，按下面「配置可疑」的改法修改。

配置可疑：已经在 turbo 里声明，但配置和脚本实际做的事对不上（1）
  web#build  构建（产出文件）
    问题：会产出 dist/**，但 outputs 里没有：命中缓存时这些文件不会恢复
    依据：`vite build`：构建（按 vite 默认的 dist 推断，vite.config 改过 build.outDir 时以实际为准），产出 dist/**

  改法：
    turbo.json 的 tasks 里加上（已有同名任务时改这几个字段）：
      {
        "build": {
          "outputs": [
            "dist/**"
          ]
        }
      }

上面对 turbo.json 的改法可以直接拿到补丁：pnpm ruleo turbo-discover --patch > turbo.patch，再 git apply turbo.patch。

其余 5 个脚本不需要改动（加 --verbose 查看每个脚本的判断依据）。
```

第一行的 `✓` 只表示命令跑完了：不带 `--check` 时它只是报告，发现了问题也不算失败。

报告最多有三节，每节都带改法：

| 结论       | 意思                                                      | 要做什么                                |
| ---------- | --------------------------------------------------------- | --------------------------------------- |
| 配置可疑   | 写进了 `turbo.json`，但缓存、outputs 或 persistent 配错了 | 照改法改 `turbo.json`                   |
| 建议加入   | 检查或构建类的脚本，值得缓存但还没写进去                  | 照改法加进 `turbo.json`                 |
| 需要人判断 | 自定义脚本（`node xxx.ts`）、不认识的工具，看不出该怎么配 | 在 `package.json` 里[写下判断](#manual) |

只有「配置可疑」会让 `--check` 失败。另外两类的脚本没进 turbo，只是少了缓存，不会给出错误的结果；有这两类时，报告的第一句会说各有几个。

### 用补丁改 {#patch}

「配置可疑」和「建议加入」的改法是确定的，`--patch` 把它们直接输出成 git diff，不用自己把 JSON 片段合并进文件：

```sh
pnpm ruleo turbo-discover --patch > turbo.patch
```

```diff
diff --git a/turbo.json b/turbo.json
--- a/turbo.json
+++ b/turbo.json
@@ -1,6 +1,6 @@
 {
   "tasks": {
-    "build": { "dependsOn": ["^build"] },
+    "build": { "dependsOn": ["^build"], "outputs": ["dist/**"] },
     "dev": { "cache": false, "persistent": true },
     "lint": {}
   }
```

看过没问题再应用：

```sh
git apply --check turbo.patch && git apply turbo.patch
```

- 只改要改的那几处，文件里的注释、缩进、键的顺序都不动
- 改在声明这个任务的地方：包自己的 `turbo.json`、根目录的 `包名#任务名`，或者根目录的 `任务名`（几个包共用的一份）
- 包里要另放一份 `turbo.json` 时，补丁里就是新建这个文件
- 在仓库根目录应用：`git apply` 会跳过当前目录以外的文件，而且不报错
- 「需要人判断」的脚本没有确定的答案，不进补丁；[写下判断](#manual) 之后再跑一次，它的改法才会出现
- `git apply --check` 失败说明文件在扫描之后变过，重新生成一次

应用之后再跑一次：

```
✓ turbo-discover（turbo-discover）
扫描了 2 个包的 6 个脚本，turbo 配置没有发现问题。

其余 6 个脚本不需要改动（加 --verbose 查看每个脚本的判断依据）。
```

::: details 还没有 turbo.json，想从零写起
先写一个空的 `"tasks": {}` 再跑：检查和构建类的脚本该怎么配都在「建议加入」里。`dev` 这类常驻任务和根目录的 `turbo:check` 不会列出来，照 [接入](#setup) 里那份加。任务的先后顺序（`dependsOn`）它不管。
:::

::: details 报告里的改法是「新建 apps/docs/turbo.json」
turbo 的任务配置按名字对所有包生效，某个包和别的包不一样时（比如文档站的产物在 `.vitepress/dist`），要在这个包里另放一份。内容照抄报告里的即可。
:::

## 参数 {#options}

| 参数        | 作用                                                                     |
| ----------- | ------------------------------------------------------------------------ |
| `--check`   | 有「配置可疑」时以 1 退出，给 `pnpm verify` 和 CI 用                     |
| `--verbose` | 列出每个脚本的类别和判断依据                                             |
| `--patch`   | 只输出对 `turbo.json` 的改法（git diff），见 [用补丁改](#patch)          |
| `--json`    | 输出 JSON：完整的结果在 `items[0].data` 里（每个脚本的类别、结论、改法） |

命令本身跑不起来时以 2 退出，第一行说明原因和怎么改：没找到 `turbo.json`（`turbo.jsonc` 也认）、没装 turbo、turbo 自己报错（如 `turbo.json` 写错）、参数或 `turboDiscover` 字段写错。

同一套检查也在 `pnpm ruleo check` 里（`pnpm ruleo check turbo`），和 `--check` 一样只有「配置可疑」算失败，见 [ruleo](/cli/usage)。

## 写下人工判断 {#manual}

「需要人判断」的脚本，判断后写进**它所在包**的 `package.json`，之后就不会再问：

```json
{
  "turboDiscover": {
    "scripts": {
      "typegen": { "category": "side-effect", "reason": "写入 src/generated/" },
      "export": { "category": "build", "outputs": ["out/**"] }
    },
    "tools": { "my-generator": "check" }
  }
}
```

- `scripts` 按脚本名写，只管本包
- `tools` 按工具名写，这个工具出现在哪个脚本里都按它判断；写在根目录的 `package.json` 时对所有包生效

| 值                                          | 意思                         |
| ------------------------------------------- | ---------------------------- |
| `"check"`                                   | 只检查，不产出文件，可以缓存 |
| `{ "category": "build", "outputs": [...] }` | 产出文件，缓存时要带上产物   |
| `"persistent"`                              | 一直运行（dev server 等）    |
| `"side-effect"`                             | 改源码或有其他副作用，不缓存 |
| `"ignore"`                                  | 不归 turbo 管                |

每个值都可以写成对象、带上 `reason`（`build` 本来就是对象，加一个字段）：为什么这样判断。判断多半是 agent 读了脚本之后写进去的，写上原因，review 的人不用再读一遍脚本；`--verbose` 的依据里也会带上它。

### 判断不准的情况 {#limits}

常见的构建、检查工具它都认识（vite、tsc、vue-tsc、tsdown、eslint、oxlint、stylelint、prettier、vitest、depcruise 等）。报告和脚本实际做的事对不上时，用上面的写法告诉它。

::: details 判断不准的几种情况：结果写到文件、改过输出目录、先清理再构建、参数挡住了子命令、少见的 shell 写法

- **结果写到文件**：`eslint -o report.json` 这类检查会产出文件，归为「需要人判断」，写成 `build` 并带上 `outputs`
- **改过输出目录**：产出目录按工具的默认值推断（vite 的 `dist`、vitepress 的 `.vitepress/dist`），在 `vite.config`、`tsdown.config` 里改过就会推断错。命令行写了 `--outDir` 时以命令行为准
- **先清理再构建**：`rimraf dist && vite build` 会被当成有副作用，`build` 开着缓存就报「配置可疑」。在这个包的 `turboDiscover.scripts` 里写 `"build": { "category": "build", "outputs": ["dist/**"] }`
- **参数挡住了子命令**：`vite --mode staging build` 这类常见参数（`--mode`、`--config` / `-c`、`--port` 等）的值它认得，会跳过；子命令前面是它不认识的参数（`vite --open build`）时，分不清 `build` 是参数的值还是子命令，归为「需要人判断」。把子命令写在最前面（`vite build --mode staging`）就不会有这个问题
- **调用本包脚本时带参数**：`pnpm build --watch` 会把 `--watch` 传给 `build` 脚本，参数可能改变它做的事（这里变成监听模式），归为「需要人判断」；`dotenv` 没用 `--` 隔开、后面又带了 `-` 开头的参数时同理
- **少见的 shell 写法**：命令替换、子 shell 直接归为「需要人判断」

:::

## 下一步 {#next}

- 每项检查在什么时候运行、报错了怎么办：[日常开发流程](./workflow)
- 想让 agent 改 `turbo.json` 时也要人确认：照 [加项目自己的关键路径](./git-hooks/configuration#risky-paths-local) 加一条 `**/turbo.json`，默认的关键路径里没有它
