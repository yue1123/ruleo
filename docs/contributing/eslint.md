# 维护 ESLint 配置

这篇面向要修改 `@ruleo/eslint-config` 本身的人。只是在项目里使用的话，不需要读这篇。

动手之前建议先读 [规则集的构成](/reference/eslint/ruleset)（规则怎么叠起来、哪些地方故意从严）和 [与 oxlint 分工](/guide/eslint/oxlint)。

## 在源码仓库里开发 {#dev}

本包在 ruleo 仓库的 `configs/eslint-config/` 下开发。仓库里的其他包（`playground/react`、`docs`）和使用方一样通过 `defineConfig` 引用它，区别只是包来自 workspace 链接而不是 npm：改了规则，这些包下一次 lint 就会用上。

和其他共享包一样，本包在仓库里**不构建**，由 Node 原生的类型擦除直接运行，写代码时的语法限制见 [在仓库里开发：在仓库里不构建](/contributing/#no-build)。

常用命令（在仓库根目录执行）：

```sh
pnpm --filter @ruleo/eslint-config test       # 跑本包的测试
pnpm --filter @ruleo/eslint-config test -u    # 确认快照变化合理后更新快照
pnpm --filter @ruleo/eslint-config typegen    # 升级或新增插件后重新生成规则类型
pnpm lint:inspect                             # 在浏览器里查看 playground/react 实际生效的配置
pnpm lint:inspect:all                         # 查看不与 oxlint 分工时的完整规则集
pnpm docs:dev                                 # 预览文档站的 Lint 规则页
```

## 目录结构 {#structure}

```mermaid
---
config:
  treeView:
    showIcons: true
    defaultIconPack: tabler
    filenameIcons:
      oxlintrc.json: json
    extensionIcons:
      .ts: file-type-ts
      .json: json
      .txt: file-text
---
treeView-beta
configs/eslint-config/
├── oxlintrc.json ## 手写的 oxlint 配置，随包发布
├── src/
│   ├── index.ts ## 入口 defineConfig：按顺序组合各组规则
│   ├── modules.ts ## 所有外部插件、预设都在这里引入
│   ├── globs.ts ## 各类文件的 glob
│   ├── gitignore.ts ## 读取项目的 .gitignore
│   ├── ancestors.ts ## 逐级向上的目录，找 .oxlintrc.json 和仓库根目录用
│   ├── oxlint.ts ## 查找 .oxlintrc.json、对齐 glob 的基准目录、关掉和 @eslint-react 重复的规则、处理关掉 oxlint 规则的注释
│   ├── rule-identity.ts ## oxlint 的规则在 ESLint 一侧叫什么：测试用的对照实现，加上生产在用的等价规则表
│   ├── cache-digest.ts ## ESLint 缓存看不到的变化算成摘要：规则读到的其他文件、本包自己的代码
│   ├── types.ts
│   ├── configs/ ## 通用规则，每组一个文件
│   ├── frameworks/ ## react.ts、vue.ts、tailwind.ts、query.ts，按开关启用
│   ├── rules/ ## 本包自己写的规则（ruleo/ 前缀），index.ts 注册成插件
│   └── generated/ ## 脚本生成的规则类型，不要手改
├── scripts/
│   └── typegen.ts ## 生成 src/generated/rule-options.d.ts
└── test/
    ├── fixtures/ ## 故意违规的样例
    ├── __snapshots__/ ## 每类文件的规则快照
    └── …… ## 测试见下文
```

`configs/` 里每组规则一个文件（`javascript.ts`、`typescript.ts`、`imports.ts`……）。其中 `project.ts`（本项目的约定）和 `disables.ts`（按文件类型放宽）排在最后，用来覆盖前面的设置。

外部模块只能在 `src/modules.ts` 里引入，并用 `@see` 注明源码地址；其他文件从 `./modules.ts` 引用，直接引用会被 lint 拦下。这样一眼就能看到本包依赖了哪些插件、去哪里查实现。

## 改一条规则 {#change-rule}

1. 在 `src/configs/` 或 `src/frameworks/` 对应的文件里改。规则的开关、级别、选项只写在 `src/`，不写进 `oxlintrc.json`
2. 运行测试。快照测试会失败并显示 diff：确认变化是你想要的，再 `test -u` 更新快照
3. 一致性测试失败时，说明改动和 oxlint 的设置冲突了（比如你改了一条 oxlint 执行的规则的选项）。按报错列出的规则，在 `oxlintrc.json` 里把它们设为 `"off"`，交给 ESLint，见 [改 oxlintrc.json](#oxlintrc)
4. 新增的规则如果是项目约定、或者选项有偏好，补一个样例和正反例（见 [样例和正反例](#examples)）
5. 规则说明的中文翻译缺失或过期时，`rule-catalog.test.ts` 会报错并给出英文原文，按它补到 `test/rule-descriptions.zh.json`。插件没写英文说明的规则（如 `vuejs-accessibility/*`），按规则文档写中文，条目里不写 `en`

改完运行 `pnpm verify`。

::: details 新开的规则是格式类规则
格式交给 Prettier，lint 里不开格式类规则（规则的 `meta.type` 是 `layout`）。开了的话 `rule-catalog.test.ts` 会失败并列出规则名：关掉它；Prettier 代替不了、确实要开的，登记进这个测试文件的 `LAYOUT_RULES_ALLOWED` 并写原因。

已经登记的比如 `import/newline-after-import`（Prettier 不增加空行）、better-tailwindcss 的类名排序（Prettier 不改字符串的内容）。登记的规则没有选项类型：`scripts/typegen.ts` 不给格式类规则生成类型。
:::

### 改 oxlintrc.json {#oxlintrc}

`oxlintrc.json` 只声明「开启 `correctness` 一类」，再把和 ESLint 配置对不上的规则设为 `"off"`。什么时候要加一条 `"off"`：

| 情况                                                                                       | 怎么发现                                             |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| 规则在 ESLint 配置里的选项或级别和 oxlint 的默认值不同，或者 ESLint 配置对某类文件关掉了它 | 一致性测试失败，列出规则名                           |
| oxlint 额外带来的规则（ESLint 配置里没有的，如 `oxc/*`）有误报                             | 仓库里的代码或样例被误报。确认是误报再关，写注释说明 |

- 在 `overrides` 里关 typescript-eslint、react-hooks 的规则，用 ESLint 一侧的名字（`@typescript-eslint/xxx`、`react-hooks/xxx`）。写成 oxlint 的名字（`xxx`、`typescript/xxx`、`react/xxx`）时 oxlint 不执行了，eslint-plugin-oxlint 却不会让 ESLint 接手，一致性测试报「丢失」
- 有两条不属于 `correctness` 的规则单独交给了 oxlint（`unicorn/prefer-ternary`、`@typescript-eslint/consistent-type-imports`），原因写在文件的注释里。带选项的那条，选项要和 `src/` 里的一样，一致性测试会检查
- `plugins` 里没有 vitest：oxlint 的 vitest / jest 插件在 `correctness` 里有二十多条规则，我们只选用了两条，所以测试相关的规则全部由 ESLint 执行

### 按文件类型放宽规则

1. 需要新的 glob 时加在 `src/globs.ts`。只用花括号写法（`**/*.{ts,tsx}`），不用 extglob：`oxlintrc.json` 的 `overrides` 会用到同样的 glob，oxlint 不认 extglob
2. 在 `src/configs/disables.ts` 里加一段配置
3. 在 `test/helpers.ts` 的 `REPRESENTATIVE_FILES` 里加一个这类文件的代表路径，快照和一致性测试才会覆盖它。漏加时 `rule-catalog.test.ts` 会提示

### Vue 的配置 {#vue}

`src/frameworks/vue.ts` 有两处要留意：

- `defineConfigWithVueTs` 只包住 Vue 自己的那几段配置，不要包整份配置。它会把 `consistent-type-imports` 当成需要类型信息的规则，对所有 `.ts` 开启 projectService：lint 变慢，不在 tsconfig 里的文件解析失败
- 无障碍规则的调整写在 `a11y()` 里，不写进 `configs/project.ts`：那里对所有项目生效，没开 `vue` 的项目里没有这个插件，ESLint 加载配置就报 `could not find plugin`

## 写一条自定义规则 {#custom-rule}

插件里没有的检查自己写，现在有 `ruleo/no-hit-area-after`、`ruleo/router-view-in-parent-route`、`ruleo/component-directory`、`ruleo/tests-directory` 四条。

1. 在 `src/rules/` 新建文件，开头的注释写清拦什么、为什么。`meta.docs.description` 写英文，报错文字写清怎么改
2. 在 `src/rules/index.ts` 注册，规则名就是 `ruleo/` 后面的部分
3. 在 `src/frameworks/` 或 `src/configs/` 对应的配置里注册插件（`plugins: { ruleo: pluginCustomRules }`）、开启规则
4. 配一个单元测试 `test/<规则名>.test.ts`：规则里的每个判断、报错的位置
5. 在 `test/fixtures/` 里放违规的样例，标上 `expect: ruleo/<规则名>`（见 [样例和正反例](#examples)）。规则要看文件系统时，样例按真实的目录结构放，如 `fixtures/src/pages/`
6. 按 [改一条规则](#change-rule) 更新快照、补中文说明

第 4、5 步漏了，`conventions.test.ts` 会失败。

规则要读被检查文件以外的东西（目录结构、别的文件）时，还要多做一步，否则 ESLint 的缓存会给出旧结果，见下一节。

## ESLint 缓存 {#cache}

每个包的 `lint` 都开着 ESLint 的缓存（`node_modules/.cache/eslint/`）。ESLint 按「被检查文件的内容 + 对它生效的配置」判断上次的结果能不能复用，下面三种变化它看不到：

| 变化                                                              | 怎么处理                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 规则读到的其他文件变了：页面、组件目录的结构，Tailwind 入口的 CSS | 已处理：`defineConfig` 把它们算成摘要写进那段配置的 `settings`，文件一变配置跟着变            |
| 本包的代码变了：规则的判断逻辑、报错文字                          | 已处理：本包的插件和 processor 拿本包代码的摘要当 `meta.version`，ESLint 把它算进配置的 hash  |
| 升级了没写 `meta.version` 的第三方插件                            | **没有处理**：升级后本地先删掉各包的 `node_modules/.cache/eslint/` 再跑 lint（CI 里没有缓存） |

两种摘要都在 `src/cache-digest.ts`。新写的规则要读其他文件时照 `pagesDigest`、`componentsDigest`、`stylesheetDigest` 的做法：算出摘要，写进开启这条规则的那段配置的 `settings`，再在 `cache-digest.test.ts` 加一条用例。

::: details 哪些插件没写 meta.version
eslint-plugin-jsdoc、eslint-plugin-unused-imports、@eslint-community/eslint-plugin-eslint-comments、eslint-plugin-vuejs-accessibility、@tanstack/eslint-plugin-query、eslint-plugin-better-tailwindcss。其余插件带着自己的版本号，升级后缓存自动失效。
:::

## 新增一个插件 {#add-plugin}

1. `pnpm add` 到本包的 `dependencies`（运行时要用，不能放 `devDependencies`）
2. 在 `src/modules.ts` 引入，用 `@see` 注明源码地址（漏了 `conventions.test.ts` 会失败）
3. 在 `src/configs/` 新建一个文件写规则，再在 `src/index.ts` 里按顺序加上
4. 用社区通用的前缀注册插件（见 [规则集的构成](/reference/eslint/ruleset#prefix)）。oxlint 也支持这个插件、但规则名的写法不同时，一致性测试（`coverage.test.ts`）会失败，按提示在 `src/rule-identity.ts` 里补上换算。生产上在 ESLint 里关掉 oxlint 规则的换算由 eslint-plugin-oxlint 完成，`src/rule-identity.ts` 是测试用的独立对照实现，外加生产在用的等价规则表
5. 运行 `pnpm --filter @ruleo/eslint-config typegen` 重新生成规则类型，否则 `typegen.test.ts` 失败
6. 按 [改一条规则](#change-rule) 的步骤更新快照、补中文说明

::: warning typegen 不要在设置了 NODE_PATH 的环境里运行
eslint-plugin-vue 会经 `NODE_PATH` 找到 `@stylistic`，生成的类型随之变化。脚本检测到 `NODE_PATH` 时会拒绝运行。
:::

## 升级插件 {#upgrade-plugin}

1. 运行 `pnpm --filter @ruleo/eslint-config typegen`：规则的选项类型来自插件，不重新生成 `typegen.test.ts` 会失败
2. 运行测试，看规则快照的 diff：预设里多了、少了哪些规则，默认选项变了没有。确认合理再 `test -u`
3. 插件改了规则的英文说明时，`rule-catalog.test.ts` 会列出要重新翻译的条目
4. 本地的 ESLint 缓存可能还是旧的，见 [ESLint 缓存](#cache)

## 升级 oxlint {#upgrade-oxlint}

`correctness` 分类包含哪些规则由 oxlint 的版本决定，升级可能多出或少掉规则。

- `oxlint` 和 `eslint-plugin-oxlint` 一起升级到同一个小版本：后者按同一版 oxlint 的规则列表在 ESLint 里关规则，两边要对得上。错开了 `oxlint-config.test.ts` 会失败
- 升级后看规则快照的 diff，确认哪些规则换了执行者
- 多出的规则有误报，或者和 ESLint 配置冲突时，在 `oxlintrc.json` 里设为 `"off"`，并写注释说明原因
- 多出 react 规则时，一致性测试会要求在 `src/rule-identity.ts` 的等价规则表（`ESLINT_REACT_EQUIVALENTS`）里登记它在 @eslint-react 里对应哪条（没有就写空数组）。核对方法：写一段违规代码，两个工具都真实跑一次，看是不是报在同一处

## 测试 {#tests}

两个工具、十几个插件拼在一起，很多问题只有真实运行才看得到。测试在 `test/` 下，随 `pnpm verify` 运行。核心是三层：

| 层     | 文件                                  | 检查什么                                                                                                                 |
| ------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 样例   | `expectations.test.ts` + `fixtures/`  | 真实运行 oxlint + ESLint，每个 `// expect: 规则名` 标记恰好报一次，且没有多余的报错                                      |
| 一致性 | `coverage.test.ts`                    | 每类文件：规则不重复（含和 @eslint-react 重复的）、不丢失，oxlint 执行的规则与 ESLint 配置不冲突（级别、选项、是否关闭） |
| 快照   | `snapshot.test.ts` + `__snapshots__/` | 每类文件每条规则由谁执行、级别、选项                                                                                     |

另外几个测试守住周边的东西：

| 文件                                      | 检查什么                                                                                                                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typegen.test.ts`                         | 生成的规则类型没有过期，并能通过类型检查                                                                                                                                    |
| `rule-catalog.test.ts`                    | 文档站的规则列表没有漏掉规则，每条规则都有中文说明                                                                                                                          |
| `rule-examples.test.ts`                   | 正反例的登记和目录对得上，反例真实报错、正例零报错                                                                                                                          |
| `rule-catalog.test.ts` 的最后一条         | 格式类规则只有登记过的那几条                                                                                                                                                |
| `oxlint-config.test.ts`                   | 查找 `.oxlintrc.json`，使用方 `extends` 后 ESLint 正确关掉 oxlint 的规则；配置在上层目录时两个工具的 glob 命中同样的文件；`oxlint` 和 `eslint-plugin-oxlint` 是同一个小版本 |
| `oxlint-directives.test.ts`               | 关掉 oxlint 规则的 `eslint-disable` 注释不被报成未使用，关掉 ESLint 规则的照常检查                                                                                          |
| `rule-identity.test.ts`                   | oxlint 的规则名换算成 ESLint 一侧的名字                                                                                                                                     |
| `cache-digest.test.ts`                    | 开着缓存真实跑两次：页面、组件目录和 Tailwind 入口引入的文件变了，缓存跟着失效；ESLint 把 `meta.version` 算进缓存，本包的插件和 processor 都带着它                          |
| `conventions.test.ts`                     | 每条自定义规则都有单元测试和样例；`src/modules.ts` 里每个模块都注明源码地址                                                                                                 |
| `<规则名>.test.ts`、`class-names.test.ts` | 自定义规则的判断和报错位置；哪些类名算热区、多语言图片                                                                                                                      |
| `unknown-class-message.test.ts`           | 热区、多语言图片类名的中文报错。它靠 better-tailwindcss 报错时带的 `data.className`，插件改了格式这里会失败                                                                 |
| `tailwind-cwd.test.ts`                    | 从仓库根目录运行 ESLint（Git hooks 的跑法）时 Tailwind 规则照常生效                                                                                                         |
| `package.test.ts`                         | 打包后装进临时项目，用 `.mjs` 和 `.ts` 配置真实跑一次（需要联网拿依赖元数据）                                                                                               |

### 样例和正反例 {#examples}

样例放在 `test/fixtures/`。在违规的那一行**上面**写标记：

```ts
// expect: eqeqeq
if (value == 1) {
}
```

`.vue` 的模板里写 `<!-- expect: 规则名 -->`。没有标记的样例文件应当零报错。

[Lint 规则](/reference/eslint/rules) 页的正反例也是样例，放在 `test/fixtures/examples/<id>/`：

1. 以 `bad` 开头的反例（带 `// expect:` 标记），以 `good` 开头的正例（零报错）。Vue 文件用 `BadXxx.vue` / `GoodXxx.vue`
2. 在 `test/rule-examples.ts` 的 `RULE_EXAMPLES` 里登记标题、分类和原因
3. `pnpm docs:dev` 查看效果

规则一改，例子跟不上就会测试失败，所以文档里的例子不会和规则脱节。

## 发布 {#publish}

由 CI 发布，见 [发版](./release)。打包时 `prepack` 会自动构建，要满足的条件见 [在仓库里开发：发布](/contributing/#publish)。本包里相对包自身定位的路径是 `OXLINT_CONFIG_PATH`，不要改成写死使用方的路径。
