# 浏览器兼容：创建项目时选档位，只分现代和兼容两档

- 状态：提议中
- 日期：2026-11-22

## 背景

有些项目要支持到 Chrome 69，比如嵌在旧版 WebView 里的页面。

本仓库的 Tailwind 相关工具都基于 Tailwind v4，包括 [`@ruleo/tailwind-utilities`](./tailwind-utilities) 的热区，以及 `@ruleo/vite-config` 生成的 [多语言图片](./i18n-images)（`bg-i18n-*`）。Tailwind v4 官方最低支持 Chrome 111 / Safari 16.4 / Firefox 128，它的输出依赖的特性有不少在 Chrome 69 上没有：

| v4 依赖的特性                                            | Chrome 起始版本 | 能否降级                                                              |
| -------------------------------------------------------- | --------------- | --------------------------------------------------------------------- |
| `@layer`（所有工具类都在里面）                           | 99              | 有 PostCSS 插件能展开，但会改变优先级；不展开时整块被丢掉，全部类失效 |
| `@property`（阴影、渐变、transform 等的变量初值）        | 85              | v4.1 加了部分兜底，覆盖不全                                           |
| `oklch()`、`color-mix()`（默认调色板、`/50` 这类透明度） | 111             | Lightning CSS 能转成 rgb，但只限静态值                                |
| `translate` / `scale` / `rotate` 独立属性                | 104             | 降不了，`translate-x-*` 等直接失效                                    |
| `:where()`                                               | 88              | 降不了（改变的是优先级语义）                                          |
| `padding-inline`、`inset`                                | 87              | Lightning CSS 能转成物理属性                                          |

表里的版本号来自 MDN 和 caniuse，实现前要逐条核对，并在真实的 Chrome 69 上验证。

所以「在 v4 的产物后面叠一串降级插件」走不通：官方不支持，每次升级都可能坏，`translate`、`:where()` 这类根本降不了。

需要兼容的部分其实不多：

| 部分                                     | 受浏览器影响吗 | 原因                                                                      |
| ---------------------------------------- | -------------- | ------------------------------------------------------------------------- |
| Tailwind 及 `@ruleo/tailwind-utilities`  | 是             | 见上表                                                                    |
| `@ruleo/vite-config` 的 JS 产物          | 是             | 已有 [`legacy`](/reference/vite/conventions#legacy) 选项（plugin-legacy） |
| TS、ESLint 核心规则、依赖检查、Git hooks | 否             | 只在开发时运行，和用户的浏览器无关                                        |

## 决策

### 只分两档，在创建项目时选定

| 档位   | 浏览器范围                        | Tailwind | 说明           |
| ------ | --------------------------------- | -------- | -------------- |
| 现代档 | Tailwind v4 的基线（Chrome 111+） | v4       | 默认           |
| 兼容档 | Chrome 69+                        | v3.4     | 创建项目时选择 |

- 档位是业务选择，符合 [创建项目](./create) 的原则：质量工具按模板固定，不给开关，创建选项只放业务选择
- 不按具体版本细分。档位多一个，工具包的测试组合就翻一倍；有更低的需求时再评估要不要加第三档

### 目标浏览器写进项目的 `browserslist`，各工具都读它

兼容档的模板层在 `package.json` 写入 `"browserslist": ["chrome >= 69"]`，以它为唯一来源：

- Lightning CSS、plugin-legacy 本来就读 browserslist
- [多语言图片](./i18n-images) 的生成插件按它决定输出 `@utility`（现代档），还是普通 CSS 类（兼容档）
- 加一项一致性检查：browserslist 要求的版本低于 Chrome 111，却装了 Tailwind v4 时，直接报错并说明怎么改

不只靠「装了哪些包」来体现档位：一年后没人能从依赖里看出这个项目为什么用 v3。

### 不复制一套 legacy 工具包，受影响的包用子路径提供兼容输出

| 包                                    | 现代档                                          | 兼容档                                                                                                    |
| ------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `@ruleo/tailwind-utilities`           | `@ruleo/tailwind-utilities`（v4 的 `@utility`） | `@ruleo/tailwind-utilities/v3`：v3 插件（`matchUtilities`，数值同样取 spacing），不用 `:where()`、`inset` |
| [多语言图片](./i18n-images)的生成插件 | 输出 `@utility bg-i18n-*`                       | 输出普通 CSS 类；`:root:lang()` 和 CSS 变量在 Chrome 49 就支持，生成的变量部分不用变                      |
| `@ruleo/vite-config`                  | —                                               | 开启 `legacy`，Chrome 69 加载降级的那份产物                                                               |
| `@ruleo/eslint-config`                | `tailwind: { entryPoint }`                      | 增加 v3 的写法（better-tailwindcss 支持 v3，传 Tailwind 的配置文件）；热区和 `bg-i18n-*` 的检查照用       |

其他共享包不分档。

### 两档的写法完全一样

热区都写 `hit-x-2`，背景图都写 `bg-i18n-banner`，`<img>` 都用 `i18nImage()`，只是背后的实现不同。

- AI 不需要知道项目在哪一档，按同一份说明写代码
- 以后从兼容档升到现代档，业务代码不用改，只跑 Tailwind 官方的升级工具，再换掉兼容层

兼容档唯一多出来的是一份**禁用清单**：Tailwind v3.4 自己也有少数工具类在 Chrome 69 上不生效，比如 flex 的 `gap`（Chrome 84）、`aspect-*`（Chrome 88）。清单要靠 lint 拦下，并写进模板生成的 CLAUDE.md / AGENTS.md，不靠人记。

### create 加一个兼容层，按层叠加

兼容档在模板仓库里做成一个层（如 `layers/legacy-browsers/`）：写入 browserslist、换 Tailwind 版本和入口、打开 `legacy`、写入禁用清单的说明。创建时按 [层组合](./create) 叠加在原模板上，不为每个模板复制一份兼容版。

已有的老项目不经过 create，需要一份接入说明：手动加哪些依赖、browserslist 怎么写。它和兼容层是同一份内容，只是一个手动做、一个由 create 做。

## 原因

- **在创建时决定，而不是事后改造**：目标浏览器在立项时就知道，事后改要换 Tailwind 大版本，成本高
- **用 v3 而不是降级 v4**：v4 的产物有些特性无法降级（见背景），v3 的输出大多是传统写法，缺的只是少数工具类，能列成清单拦下
- **子路径而不是单独的 `-legacy` 包**：热区的数值规则、类名判断、文档和测试可以共用一份；分包后两边会慢慢走样
- **browserslist 作为唯一来源**：现有工具链（Lightning CSS、plugin-legacy）已经在用它，不用再发明一个配置项

考虑过、没有选的：

- **一整套 legacy 工具包**：真正受浏览器影响的只有 Tailwind 和 JS 产物，其余都一样，复制一套只会让维护量翻倍
- **v4 后面加 PostCSS 降级**：见背景，降不干净，官方不支持
- **按具体版本支持任意目标**：组合爆炸，测试不过来

## 代价与约束

- 兼容档用的是 Tailwind v3，享受不到 v4 的新特性；`@ruleo/tailwind-utilities` 的每个新工具类都要同时给出 v3 的实现，或者明确写出「兼容档不提供」
- 热区在 v3 下不能用 `:where()` 自动补 `position: relative`，元素原有的 `absolute` / `fixed` 能不能盖过它要重新设计（或者兼容档要求手写 `relative`），需要实测
- 要能在真实的 Chrome 69 上测试（旧版 Chromium、真机或云测服务），内置浏览器是新版 Chrome，测不了
- 模板仓库的地址还没定，兼容层要等模板仓库确定后才能加；本仓库能先做的是工具包一侧：兼容输出、读 browserslist、一致性检查

## 待确认

- 需要兼容的项目现在用 Tailwind v3（哪个版本），还是还没用 Tailwind
- 兼容档的热区要求手写 `relative`，还是像现代档一样自动补
- 兼容输出用子路径（本文的倾向），还是单独建包
- Chrome 69 的实测环境用哪种
- 废弃写法的检查（`property-no-deprecated`、`declaration-property-value-keyword-no-deprecated`）现在对所有项目暂时关着：只在现代档开启，还是继续关着
