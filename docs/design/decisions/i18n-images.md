# 多语言图片：从图片目录生成 CSS 变量和类型化的地址表

- 状态：试验中
- 日期：2026-11-22

## 背景

有些图片带文字或带地区特色（横幅、活动图、引导图），每种语言要用不同的图，有的是背景图，有的是 `<img>`。在 Tailwind 项目里，直觉的写法都行不通：

- **拼接的类名不生成 CSS**：Tailwind 扫描源码里完整的类名，`bg-[url(/img/${lang}/banner.png)]` 扫描不到，什么都不生成，也不报错
- **CSS 里拼不出路径**：`url()` 里不能写 `var()`（`url(var(--x))` 会被当成一个 url token，整条声明失效）；可以拼路径的 `src()` 函数浏览器还没有实现
- **`/` 开头的地址不经过 Vite**：写在类名里的 `bg-[url(/img/zh/banner.png)]` 指向 `public/`，没有 hash，CDN 缓存要靠手动改名

前提是新功能不能影响 AI 开发：用法一看就懂，写错能报错。

## 调研

| 做法                                                                                                                                                        | 对 AI 友好吗                                                        | 缺图时                 | 构建 / hash                          | 局限                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tailwind variant：`@custom-variant lang-en (&:lang(en))` 或任意 variant `[&:lang(en)]:`，每种语言写一个类                                                   | 差：语言越多类名越长，路径写在类名里，写错不报错                    | 要手写默认的类         | `/` 开头的地址不经过 Vite，没有 hash | 社区只有 v3 的插件（[tailwindcss-language-variant](https://npmjs.com/package/@ganmahmud/tailwindcss-language-variant)）；[讨论 #16442](https://github.com/tailwindlabs/tailwindcss/discussions/16442) 只演示了 variant 本身 |
| CSS：`:lang()` 切换 CSS 变量，`background-image: var(--x)`                                                                                                  | 好：业务代码只写一个固定的名字                                      | 天然回退：没覆盖就继承 | 相对路径的 `url()` 由 Vite 加 hash   | [变量里的相对 url 按「用它的样式表」解析](https://firefoxic.github.io/test-custom-properties-working-with-url)，必须交给构建工具改成绝对地址                                                                                |
| `image-set()`                                                                                                                                               | —                                                                   | —                      | —                                    | 只管倍图和格式，不管语言，可以和上一种组合                                                                                                                                                                                  |
| 构建插件：[webpack-localize-assets-plugin](https://www.github.com/privatenumber/webpack-localize-assets-plugin)、vite-plugin-i18next-loader 等              | 一般                                                                | 各插件不同             | 每种语言一份产物                     | 处理的是文案，没找到处理图片目录的 Vite 插件                                                                                                                                                                                |
| i18n 库（vue-i18n、i18next / react-i18next、next-intl、Nuxt i18n）                                                                                          | 差：社区做法是把图片路径写进文案（`t('img.banner')`），key 是字符串 | 走文案的 fallback      | 路径字符串不经过打包，没有 hash      | **都没有内置的图片本地化**；背景图还要自己写内联 style                                                                                                                                                                      |
| 手写映射表 `{ zh: …, en: … }` + 回退链（[frontendchecklist](https://frontendchecklist.io/rules/i18n/locale-images) 推荐的「完整语言 → 主语言 → 默认语言」） | 一般：要人记得每加一张图改一次表                                    | 按回退链               | 用 `import` 写的有 hash              | 只管 `<img>`，背景图还要另想办法                                                                                                                                                                                            |

结论：没有现成的完整方案。可靠的组合是「CSS 变量 + `:lang()`」管背景图、「类型化的地址表」管 `<img>`，两者都从同一个图片目录得到。

## 决策

在 `@ruleo/vite-config` 的 `conventions()` 里加 `i18nImages` 选项（默认开启，没有图片目录时什么都不做），实现在 `configs/vite-config/src/features/i18n-images/`：

- 图片按语言放目录：`src/assets/i18n/<语言>/<名字>.png`，语言目录名就是 `<html lang>` 的写法（`zh`、`en`、`zh-TW`），子目录用 `-` 连进名字（`home/hero.png` → `home-hero`）
- dev 启动和 build 时扫描一次，dev 运行中监听图片目录、有增删时重新生成（见[修订](#revision-watch)），生成两个要提交的文件：
  - `src/i18n-images.css`：`:root` 上是默认语言的 `--i18n-<名字>: url(相对路径)`，`:root:lang(<语言>) { … }` 覆盖，再给每张图一个 `@utility bg-i18n-<名字>`。项目的 Tailwind 入口 `@import` 它
  - `src/i18n-images.ts`：`i18nImage(名字, 语言)` 给 `<img src>` 用，名字是字面量类型，语言按 `:lang()` 的规则匹配（`en-US` → `en` → 默认语言）
- 当前语言以 `<html lang>` 为准：背景图靠 CSS 自动切换；`<img>` 由调用方传入 i18n 库当前的语言，所以 React 和 Vue 共用同一个函数，不需要各写一套 hook
- 某个语言缺图时回退到默认语言并在 dev / build 时警告；默认语言缺图、目录或文件名写错直接报错
- 写错能报错：`bg-i18n-baner` 由 `@ruleo/eslint-config` 的 `no-unknown-classes` 报出（检查范围从 `hit-*` 扩大到 `bg-i18n-*`，报错换成中文提示）；`i18nImage('baner', …)` 是类型错误

## 原因

### 为什么生成真实文件，不用虚拟模块 {#why-files}

Tailwind 只认 CSS 入口引入的文件，`@ruleo/eslint-config` 的类名检查按同一个入口编译类名，`tsc` / `vue-tsc` 只读磁盘上的文件。虚拟模块只有 dev server 运行时才存在，lint 和类型检查都看不到，写错的名字就查不出来。做法和 `env` 生成 `src/environment.d.ts` 一致：文件提交进仓库，没变化时不重写。

### 为什么每张图一个固定的工具类 {#why-utility}

`bg-i18n-banner` 是完整的字面量：Tailwind 扫描得到，better-tailwindcss 能判断它是否存在，agent 看到就知道是背景图。也考虑过用一个 `@utility bg-i18n-*` 加 `--value(--i18n-*)` 从主题变量取值，生成的 CSS 更短，但读起来要先懂 `--value()`；逐个写出来，生成文件本身就是「有哪些图」的清单。

### 为什么不在类名里写语言 {#why-not-variant}

`lang-en:bg-…` 这类 variant 让每处用到图片的地方都要列出所有语言，加一种语言要改所有用到的地方。CSS 变量把「这张图在每种语言下是哪个文件」集中在生成文件里，业务代码只写一个名字。

### 为什么扫描目录，而不是手写映射表 {#why-scan}

图片已经按语言放好，目录本身就是映射表。手写一份 CSS 时每加一张图要改两处，agent 容易漏掉，还要另写 lint 规则核对表和目录是否一致。扫描在 dev 启动和 build 时做，dev 运行中也会随目录变化重新扫描（最初不监听，见[修订](#revision-watch)）。

### 生成文件为什么默认放在 `src/` 根目录 {#why-src-root}

和 `env` 生成的 `src/environment.d.ts` 放在同一处，生成文件的位置有统一的规律；就在 CSS 入口旁边，`@import './i18n-images.css'`、`@/i18n-images` 都很直观；根目录的文件不属于任何分层，各层都能引用。考虑过的其他位置：

- 放进图片目录（`src/assets/i18n/index.*`）：扫描时要特意跳过，生成的代码和素材混在一起
- 统一的 `src/generated/`：要一致就得连 `environment.d.ts` 一起挪，改动已有项目的默认值；只挪这一个反而不一致
- 按分层拆成 `src/styles/` + `src/utils/`：同一份结果分在两处，`utils/` 约定只放手写的纯函数

项目想放别处时用 `css` / `ts` 选项，生成文件里的相对路径跟着位置计算。

### 为什么放在 `@ruleo/vite-config` {#why-vite-config}

生成依赖构建工具：要在 dev / build 时运行，url 交给 Vite 加 hash，`<img>` 的地址用 Vite 的 `import.meta.glob(…, { query: '?url' })` 取。`@ruleo/tailwind-utilities` 保持纯 CSS、不构建（见 [Tailwind 工具类](./tailwind-utilities#why-separate)）。生成的 CSS 用的是 Tailwind 的 `@utility`，所以这个功能只适合 Tailwind v4 项目；不用 Tailwind 的项目不建图片目录就不受影响。

## 代价与约束

- 只认 `<html lang>`：页面局部写的 `lang` 不会切换图片
- 图片地址在 `:root` 上解析：生成文件里的 `url()` 是相对生成文件的路径，由 Vite 改成带 hash 的绝对地址。生成的 CSS 放在子目录、经 Tailwind 的 `@import` 内联时也会按生成文件的位置改写（有经 `@tailwindcss/vite` 真实构建的测试）；`base: './'` 这类相对 base 没有实测过
- 每种语言的图都会进构建产物（hash 各自独立），但浏览器只下载当前语言的背景图；`<img>` 的地址表用 `import.meta.glob` 的 `eager` + `?url` 一次取出所有语言的地址，只是字符串，不会下载图片
- 没开 dev 时增删图片，要运行一次 dev 或 build 才会更新生成文件和类型；lint 的报错里写明了这一点
- 暂不支持 `@2x` / `@3x` 倍图。以后需要时，同名的 `banner@2x.png` 可以合成 `image-set()`，`i18nImage` 另返回 `srcset`
- `no-unknown-classes` 只检查 `bg-i18n-` 开头的类名；直接写 `bg-(image:--i18n-baner)` 查不到，文档里只推荐 `bg-i18n-*`

## 修订：代码审查后的修正（2026-11-22） {#revision-review}

- **`<img>` 的地址改用 `import.meta.glob`**：最初写的是 `new URL(相对路径, import.meta.url).href`，Vite 只在客户端构建里改写它，SSR 里得到的是 `file://` 地址。改成一条 `import.meta.glob([…], { eager: true, query: '?url', import: 'default' })`：dev、build、SSR、Vitest 里都是能放进 `src` 的地址。没有逐个 `import`，免得生成的文件受使用方 import 排序规则的影响
- **没有一张图片时不生成**：只有空的语言目录时，生成的 `I18nImageName` 是空的联合类型，写不出合法的 TS；改为不生成（写了 `defaultLang` 时报错）
- **图片删光后旧的生成文件还在时报错**：旧文件还引用着已删除的图片，构建会报一个看不出原因的「找不到文件」。不自动删除，因为 CSS 入口里的 `@import` 要人一起去掉
- **语言目录只差大小写时报错**：大小写敏感的文件系统上 `zh-TW` 和 `zh-tw` 可以同时存在，生成的 TS 会有重复的键
- **路径里的特殊字符直接报错，不转义**：空白、引号、括号、`#`、`?`、`%`、反斜杠写进 `url()` 和 `import.meta.glob` 都不安全，转义后的写法又会被使用方的 Prettier 改来改去；Windows 上跨盘符写不出相对路径，也报错
- **`i18nImage` 认 `zh_CN` 这种下划线写法**，查找只认自己的键（`Object.hasOwn`），`constructor` 之类的名字回退到默认语言
- **符号链接的目录照常扫描**：用 `statSync` 跟随链接，记录走过的真实路径，链接指回上层也不会无限递归；`dir` 指向文件时报错

## 修订：dev 运行中监听图片目录（2026-11-22） {#revision-watch}

最初只在 dev 启动和 build 时扫描，理由是图片很少变、不想多一个常驻的文件监听。实际用下来，增删图片后要记得重启 dev，否则新图片的类名和 `i18nImage` 的名字都报「不存在」，代价比监听本身大。改为：

- **复用 Vite 的文件监听**（`server.watcher`），不另开监听：项目根目录里的图片目录本来就在 Vite 的监听范围内，`dir` 指到根目录外时用 `watcher.add` 加进去
- **目录里有任何改动就重新生成**，包括 `change`：macOS 的文件事件会合并，新建的文件有时报成 `change`。改图片内容时生成结果不变，不会写文件
- **连续的改动合成一次**（50ms），一次拖进多张图只生成一次
- **出错不中断 dev**：启动时出错照常报错退出；运行中出错打印在终端、推到浏览器的错误浮层上。改好后生成的文件有变化时由热更新关掉浮层；没有变化时（如删掉刚加的、名字不合规的图）不会写文件、也就没有热更新，所以刷新一次页面
- **缺图的警告只在生成结果变化时打印**：改一张图的内容也会触发重新生成，不重复刷出同样的警告
- 事件给出的路径可能是真实路径（macOS 的 `/var` 实际是 `/private/var`，项目也可能在符号链接下），判断是否在图片目录里时两种写法都认

## 修订：默认语言默认是中文（2026-11-22） {#revision-default-lang}

最初 `defaultLang` 没有默认值、有图片目录时必填，理由是默认语言决定 `:root` 上的图和缺图时回退到谁，猜错了不会报错。改为默认 `zh`：这套工具面向的项目以中文为主语言，每个项目都写一遍 `defaultLang: 'zh'` 是重复的样板。猜错的风险由报错兜住：图片目录里没有 `zh/` 时报错，提示新建或改 `defaultLang`。

「没写」和「写了 `zh`」仍然区分：明确写了 `defaultLang` 而图片目录不存在或没有图片时报错；没写时什么都不做，没用这个功能的项目不受影响。
