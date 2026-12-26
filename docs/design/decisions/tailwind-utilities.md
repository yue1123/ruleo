# Tailwind 工具类：一份 CSS，用 v4 的 `@utility` 定义

- 状态：试验中
- 日期：2026-11-20（2026-11-21 修订：热区自己补上 `relative`，见 [修订](#revision-relative)；2026-11-22 修订：用 ESLint 检查类名，见 [修订](#revision-lint)，同日收窄为只查 `hit-*`，见 [修订](#revision-lint-narrow)，并加了 v3 旧类名和规范写法的检查，见 [修订](#revision-lint-more)；同日检查范围加上多语言图片 `bg-i18n-*`，见 [修订](#revision-lint-i18n)）

## 背景

项目里用 Tailwind 时，有几类需求反复出现，手写又容易出错，比如热区（扩大小按钮的点击范围）。每个项目各写一份，写法不一致，agent 也只能照着当前项目里碰巧有的写法去猜。

这类工具类和 ESLint、dependency-cruiser 那些包不同：它们不是约束，而是**能力**。抽成共享包的价值在于：写法统一、边界情况想清楚一次、agent 能按一份说明使用。

对 agent 来说，Tailwind 有两个特别不友好的地方，设计时要避开：

- **认不出的类名不报错**：写错的类名什么都不生成，页面上也看不出来
- **类名必须是完整的字面量**：拼接出来的类名（`` `hit-x-${n}` ``）扫描不到

## 决策

新建 `packages/tailwind-utilities`（`@ruleo/tailwind-utilities`），只有 CSS，用 Tailwind v4 原生的 `@utility` 定义工具类。使用方在 `@import "tailwindcss"` 之后 `@import "@ruleo/tailwind-utilities"`。

- **命名跟着 Tailwind 原生走**：`hit-x-2` 对应 `px-2`，数值用同一套 spacing 刻度，也支持任意值 `hit-x-[10px]`。agent 看到类名基本能猜出含义，不需要先学一套私有写法
- **用户写的原生类优先**：工具类需要的前提（如热区要求元素是定位元素）自己补上，但写在 `:where()` 里、优先级为 0，元素上写的原生类总能覆盖它。不要求使用方多写配套的类：漏写不报错，正是 agent 最容易出错的地方
- **不构建**：`exports` 直接写成字符串 `"./src/index.css"`，任何解析条件（包括 Tailwind `@import` 用的 `style`）都匹配到它
- **框架无关**：React 和 Vue 都只是在 `class` 里写类名，不需要分别出预设
- 给 agent 的用法说明写在 [指南](/guide/tailwind#agents) 里，由使用方复制进项目的 `CLAUDE.md`

## 热区的实现选择 {#hit-area}

扩大点击范围有两种常见做法：

| 做法                | 问题                                                                                |
| ------------------- | ----------------------------------------------------------------------------------- |
| 伪元素向外伸出      | 元素必须是定位元素（工具类自己补上）；占用一个伪元素                                |
| 负 margin + padding | 和元素自己的 `px-*` / `mx-*` 冲突，两个工具类谁覆盖谁取决于生成顺序，agent 很难看出 |

选伪元素。具体写法的每一处取舍（用 `::after`、变量写在伪元素上、`isolation` + `z-index: -1`）见 [热区参考](/reference/tailwind/hit-area#output)。其中层叠的问题是在浏览器里实测发现的：最初的写法没有 `z-index`，`::after` 作为最后一个定位子元素，盖住了元素里嵌套的按钮。

## 原因 {#why}

### 为什么不用 JS 插件 {#why-not-plugin}

Tailwind v4 的主要配置方式是 CSS（`@theme`、`@utility`、`@custom-variant`），JS 插件需要 `@plugin` 额外引入，是兼容 v3 的写法。CSS 写的工具类，生成的规则和源码几乎一一对应，人和 agent 都能直接读懂。

### 为什么不放进 `@ruleo/vite-config` {#why-separate}

Tailwind 的工具类和构建工具无关，用 PostCSS 或 Tailwind CLI 的项目也能用；不用 Tailwind 的项目也不该装上它。

## 后果 {#consequences}

- 拼错的数值（`hit-x-1.3`）、同一元素上再写 `after:` 由 ESLint 检查，见 [修订](#revision-lint)
- 元素被显式设成 `static` 时热区会对齐到别的祖先，只写在文档里
- 新增的工具类都放在本包，每个功能一个 CSS 文件，由 `src/index.css` 引入

## 修订：热区自己补上 `relative`（2026-11-21） {#revision-relative}

最初的设计要求使用方自己写 `relative`，并打算用 ESLint 规则检查漏写。讨论后改为工具类用 `:where(&) { position: relative }` 自己补上：

- lint 只能看到写在代码里的类名字符串：组件内部写了 `relative`、定位写在 CSS Module 或 `<style scoped>` 里、类名动态拼接，都会误报或漏报；而且 agent 不跑 lint 时照样出错
- `:where()` 的优先级为 0，覆盖元素原本定位的担心不成立：同在 utilities 层的 `absolute` 等类优先级更高，不在 layer 里的样式本来就优先。浏览器实测了无定位、`absolute`、`fixed`、`sticky`、不在 layer 里的普通样式写的 `absolute`（CSS Module、Vue scoped 编译后就是这种）、`@layer components` 写的 `absolute` 几种情况，都符合预期
- 代价：写在 `@layer components` 里的 `position` 会被覆盖（layer 的先后比优先级先比较），元素显式写 `static` 时热区失效。两者都写在 [热区参考](/reference/tailwind/hit-area#limits) 里

## 修订：用 ESLint 检查类名（2026-11-22） {#revision-lint}

写错的类名（如 `hit-x-1.3`）Tailwind 什么都不生成，热区和 `after:` 写在同一个元素上会互相覆盖，两者都不报错。改为在 `@ruleo/eslint-config` 里加 `tailwind: { entryPoint }` 开关：

- **类名是否存在交给 [eslint-plugin-better-tailwindcss](https://github.com/schoero/eslint-plugin-better-tailwindcss) 的 `no-unknown-classes`**：它加载项目的 CSS 入口，用 Tailwind 自己编译每个类名。没有自己写正则模仿 `--value()` 的规则：判断依据就是 Tailwind，升级不会对不上；以后新增的工具类自动覆盖；普通 Tailwind 类名写错（`text-gray-450`）也能查出来
- ~~检查所有类名，不只查 `hit-*`~~（已收窄为只查 `hit-*`，见 [下一条修订](#revision-lint-narrow)）。当时只开这一条时实测：1000 个组件文件完整跑一遍多 2 秒左右（后来加了更多规则，耗时见 [下文](#revision-lint-more)）
- **热区和 `after:` 由自己写的 `ruleo/no-hit-area-after` 检查**：better-tailwindcss 的 `no-conflicting-classes` 实测不合用：`hit-x-2 hit-y-2`（都设置了 `isolation`）被误报成冲突，真正冲突的 `hit-2 after:…` 又发现不了
- 同时开 `no-concatenated-classes`（拼接的类名扫描不到）和 `no-duplicate-classes`；排序、换行等格式类规则不开，格式交给 Prettier（排序后来改由 ESLint 执行，见 [修订](#revision-class-order)）
- 检查是静态的：从变量、props 传进来的类名查不到

## 修订：`no-unknown-classes` 只查 `hit-*`（2026-11-22） {#revision-lint-narrow}

上一条修订让 `no-unknown-classes` 检查所有类名，接着发现 Vue 组件 `<style>` 里定义的类（不管是否 `scoped`）都被报成未知：插件只认 CSS 入口和它 `@import` 的文件。上游有同样的 [issue #273](https://github.com/schoero/eslint-plugin-better-tailwindcss/issues/273)（2025-12 提出，仍未解决），作者倾向于认为这是期望的行为。React 引入的普通 CSS 文件里的类名也一样会被误报。

考虑过的做法：

| 做法                                                  | 为什么不选                                                                                                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 包装规则，当前文件 `<style>` 里定义的类算已知         | 要解析 `<style>`，还原 SCSS / Less 的嵌套（`&__title`），依赖插件内部的报错格式；复杂度和收益不成比例                                                    |
| 只查「像 Tailwind」的类名（按 Tailwind 的工具类前缀） | 实测常见的自定义类名约一半会撞上前缀（`content-wrapper`、`table-header`、`flex-center`），Vue 的误报只解决一部分；前缀本身拼错（`itmes-center`）又查不到 |

改为**只查热区类名 `hit-*`**：用插件现成的 `ignore` 选项写一条正则，不是 `hit-` 开头（可以带 variant 和 `!`）的类名一律放过，不需要任何代码。最初的需求（热区数值写错）完整保留，判断依据仍然是 Tailwind；放弃的是讨论中顺带加进来的「普通 Tailwind 类名写错」的检查。`tailwind` 选项随之去掉 `ignore`，只留 `entryPoint`。以后纯 Tailwind 的项目需要全量检查时，再加开关。

## 修订：检查 v3 旧类名、统一成规范写法（2026-11-22） {#revision-lint-more}

逐条实测了 better-tailwindcss 剩下的规则，加了三条：

- **`no-deprecated-classes`**：AI 的训练数据里大量是 Tailwind v3 写法。改了名的类（`flex-shrink-0` → `shrink-0`）可以自动修复；v4 已删除的类（`bg-opacity-50`）写了什么都不生成，`no-unknown-classes` 只查 `hit-*` 时发现不了，正好由它补上。它只认一份固定的旧类名清单，不会误报组件自己定义的类
- **`enforce-canonical-classes`**：用 Tailwind 官方的规范化逻辑（编辑器插件 Tailwind IntelliSense 用的也是这套），把等价写法统一成一种（`w-4 h-4` → `size-4`、`p-[0.5rem]` → `p-2`、`!flex` → `flex!`、`bg-[var(--x)]` → `bg-(--x)`）。这条是统一写法而不是查错，和最初「只开查错的规则」的原则不同；因为全部可以自动修复，提交时的 hook 会直接改掉，所以开启。代价是速度：实测 1000 个组件文件（4 万个 `className`）它一条约 26 秒（每个文件约 25 毫秒），六条规则合计约 36～43 秒，不开时约 1 秒；有缓存时只检查改动的文件，没有缓存的完整检查要付出全部耗时。权衡后保留：日常开发（编辑器、缓存、提交时只查暂存文件）每个文件只多约 25 毫秒，统一写法的收益更大；完整检查变慢可以接受。v3 改名的类会和上一条各报一次，修复结果相同
- **`no-unnecessary-whitespace`**：上一条合并类名时会在字符串里留下多余的空格（实测 `w-4 h-4` 修复后是 `"size-4 "`），Prettier 不改字符串内容，需要它清掉

没有加的：`enforce-shorthand-classes`、`enforce-consistent-important-position`、`enforce-consistent-variable-syntax` 已被 `enforce-canonical-classes` 覆盖；类名排序（`enforce-consistent-class-order`）应该交给 Tailwind 官方的 Prettier 插件（这个插件一直没有装上，后来改由 ESLint 执行，见 [修订](#revision-class-order)）；`enforce-logical-properties`（`ml-*` → `ms-*`）只在支持从右往左的语言时有用，暂不开；`no-conflicting-classes` 的误报见上文。

### 热区的报错换成具体提示 {#hit-area-message}

插件对写错的类名只报 `Unknown class detected: hit-x-1.3`。`@ruleo/eslint-config` 给 `no-unknown-classes` 包了一层：报出的类名是 `hit-*` 时，换成简短的中文提示：数值写错时直接说「写法同 padding / margin（`p-*`、`m-*`）」，方向写错时列出 `hit-x-*` / `hit-y-*` / `hit-*`。热区的数值写法和 `p-*` 完全相同，agent 和人都熟悉 padding 的写法，一句话就够了，不逐条解释 0.25 倍数、方括号长度这些规则。类名对不对仍然由 Tailwind 判断，只改报错文字。

这依赖插件报错时带的 `data.className`（插件内部的格式）。插件改了格式时热区的报错会退回成英文提示，不会漏报；`test/unknown-class-message.test.ts` 真实运行 ESLint 检查报错文字，升级插件后会失败提醒。

## 修订：`no-unknown-classes` 加上 `bg-i18n-*`（2026-11-22） {#revision-lint-i18n}

`@ruleo/vite-config` 新增了 [多语言图片](./i18n-images)，按图片目录生成 `bg-i18n-<名字>`。名字写错时 Tailwind 同样什么都不生成，所以 `ignore` 正则改为放过「既不是 `hit-*`、也不是 `bg-i18n-` 开头」的类名（`src/rules/class-names.ts` 的 `NOT_CHECKED`），报错同样换成中文提示（包装从 `hit-area-message.ts` 改名为 `unknown-class-message.ts`）。思路不变：只查本仓库自己提供的类名，判断依据仍然是 Tailwind。

## 修订：类名排序由 ESLint 执行（2026-11-24） {#revision-class-order}

上一条修订说类名排序交给 Tailwind 官方的 Prettier 插件，但这个插件一直没有装进模板，两边都没管，类名不会自动排序。补上时比较了两种做法：

| 做法                                                            | 好处                                                                                                 | 问题                                                                                                                                                        |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier 插件 `prettier-plugin-tailwindcss`                     | Tailwind 官方的做法；`.html` 里的类名也能排                                                          | 模板要多装一个依赖；Tailwind v4 必须配 `tailwindStylesheet`，不配时认不出 `hit-*` 这类自定义工具类；monorepo 里每个 Tailwind 包都要在 Prettier 里单独配一份 |
| ESLint 规则 `better-tailwindcss/enforce-consistent-class-order` | 复用 `tailwind: { entryPoint }` 已经加载的 CSS 入口，使用方零配置；monorepo 里每个包天然用自己的入口 | 推翻了「格式交给 Prettier」的分工；只排 ESLint 检查的文件，纯 `.html` 里的类名不排                                                                          |

选 ESLint 规则。实测两者排出的顺序完全相同（规则默认的 `official` 顺序调用的就是 Tailwind 自己的排序），都能认出 `hit-*`、`bg-i18n-*`。性能差别很小：200 个组件文件，Prettier 加插件后从约 925 毫秒变成约 1155 毫秒，ESLint 加这条规则后从约 4.49 秒变成约 4.55 秒；ESLint 便宜是因为其他 Tailwind 规则已经加载过 CSS 入口，排序规则直接复用。可以自动修复，编辑器保存和提交时都会排好。

## 修订：模板带上 Tailwind（2026-12-26） {#revision-template}

`vue-app` 模板加了 `tailwind` 层：Tailwind v4、本包和 `src/style.css`，类名检查也打开了。原来模板不带 Tailwind，热区、类名检查和排序要项目自己接入才用得上。
