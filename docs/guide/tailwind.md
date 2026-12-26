# Tailwind 工具类

用 Tailwind CSS v4 的项目可以加上两种现成的类名：扩大小按钮点击范围的热区 `hit-*`，按语言自动换图的 `bg-i18n-*`。

`create-ruleo` 生成的项目已经接好了 Tailwind、热区和类名检查；已有的项目要用先 [接入](#setup)。React 和 Vue 项目用法相同。

## 它提供什么 {#what}

| 功能       | 写法                                       | 来自                                      |
| ---------- | ------------------------------------------ | ----------------------------------------- |
| 热区       | `hit-x-*`、`hit-y-*`、`hit-*`、`debug-hit` | `@ruleo/tailwind-utilities`               |
| 多语言图片 | `bg-i18n-<名字>`、`i18nImage()`            | `@ruleo/vite-config` 的 `conventions()`   |
| 类名检查   | 上面两种类名写错时报错                     | `@ruleo/eslint-config` 的 `tailwind` 选项 |

### 热区 {#hit-area}

图标按钮看起来很小，但手指要点得到。加上热区，可点击的范围向外扩一圈，布局不变：

```html
<button class="hit-x-3 hit-y-2" type="button" aria-label="关闭">
  <CloseIcon class="size-4" />
</button>
```

<figure class="gh-fig">
<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:24px 48px;padding:32px 16px;border:1px solid var(--vp-c-border);border-radius:8px;background:var(--vp-c-bg-soft)">
<div style="position:relative;display:flex;align-items:center;justify-content:center;width:32px;height:32px;border:2px solid var(--vp-c-text-1);border-radius:6px;background:var(--vp-c-bg);font-size:14px;line-height:1">✕<span style="position:absolute;inset:-18px -26px;border:1px dashed var(--vp-c-danger-1);background:var(--vp-c-danger-soft)"></span></div>
<div style="font-size:13px;line-height:1.8;color:var(--vp-c-text-2)">实线：按钮看起来的大小<br>虚线：点得到的范围<br><code>hit-x-3</code> 左右各多 12px，<code>hit-y-2</code> 上下各多 8px</div>
</div>
<figcaption>示意图，放大了两倍</figcaption>
</figure>

- `hit-x-*` 管左右，`hit-y-*` 管上下，`hit-*` 管四周
- 数值和 `px-*` 是同一套刻度，任意长度写在方括号里：`hit-x-[10px]`
- 调试时临时加 `debug-hit`，页面上会画出这圈虚线

全部类名、生成的 CSS 和限制见 [热区](/reference/tailwind/hit-area)。

## 接入 {#setup}

安装 Tailwind、它的 Vite 插件和本包：

```sh
pnpm add -D tailwindcss @tailwindcss/vite @ruleo/tailwind-utilities
```

在 `vite.config.ts` 里加上 Tailwind 的插件：

```ts
/// <reference types="vitest/config" />
// 约定（路径别名读 tsconfig、环境变量类型、构建元数据、测试默认值）来自 @ruleo/vite-config，
// 这里只写本应用自己的配置；第一行给 test 字段带上类型

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite' // [!code ++]

import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  plugins: [vue(), tailwindcss(), conventions()], // [!code highlight]
})
```

新建 `src/style.css`。写了 `@import 'tailwindcss'` 的这个文件，下文叫「CSS 入口」：

```css
@import 'tailwindcss';
@import '@ruleo/tailwind-utilities';
```

在 `src/main.ts` 的第一行引入它：

```ts
import './style.css'
```

类名写错的检查要另外开启，见 [用 ESLint 检查类名](#lint)。编辑器装了 Tailwind CSS IntelliSense 扩展时，`hit-x-` 等类名会出现在补全里。

::: details 项目已经接好 Tailwind v4（4.3 及以上）
只装 `@ruleo/tailwind-utilities`，再在 CSS 入口里加一行 `@import '@ruleo/tailwind-utilities';`，不用改 Vite 配置。
:::

::: details 为什么是一份 CSS，不是 JS 插件
Tailwind v4 本来就用 CSS 来配置，JS 插件是兼容 v3 的写法。用 CSS 写的工具类，生成的样式和源码几乎一一对应，出了问题打开源码就能看懂。详见 [架构决策](/design/decisions/tailwind-utilities#why-not-plugin)。
:::

## 多语言图片 {#i18n-images}

带文字的横幅、活动图，每种语言要换一张。把语言拼进类名或路径的写法 Tailwind 扫描不到，改由 `conventions()` 按图片目录生成固定的类名。这个功能默认开启，`vite.config.ts` 不用改。

图片放进 `src/assets/i18n/<语言>/`，语言目录名用 `<html lang>` 的写法：

```
src/assets/i18n/
├── zh/
│   ├── banner.svg
│   └── badge.svg      # en 没有这张，英文页面显示中文的
└── en/
    └── banner.svg
```

运行 `pnpm dev` 或 `pnpm build`，生成 `src/i18n-images.css` 和 `src/i18n-images.ts`（都要提交，不要手改）。在 CSS 入口里引入前者：

```css
@import 'tailwindcss';
@import '@ruleo/tailwind-utilities';
@import './i18n-images.css';
```

背景图写类名，`<img>` 用从 `@/i18n-images` 引入的 `i18nImage()`：

```html
<!-- 背景图：按 <html lang> 自动切换 -->
<div class="bg-i18n-banner h-20 bg-contain bg-no-repeat" />
<!-- <img>：传入当前语言，如 vue-i18n 的 locale -->
<img alt="" :src="i18nImage('banner', locale)" />
```

- **切换语言时同步改 `<html lang>`**（把 `document.documentElement.lang` 设成当前语言），背景图靠它切换
- **某个语言缺图时显示默认语言的图**。默认语言是 `zh`，不是中文的项目写 `conventions({ i18nImages: { defaultLang: 'en' } })`

::: details 只用背景图时，`pnpm depcheck` 警告 `src/i18n-images.ts` 没用到

没有任何地方引用 `i18nImage()` 时，依赖检查会有一条 `no-unused-files` 警告。这个文件不要删，在 `.dependency-cruiser.ts` 里排除它：

```ts
export default defineConfig({
  framework: 'vue',
  rules: { 'no-unused-files': { exclude: { to: [String.raw`^src/i18n-images\.ts$`] } } }, // [!code ++]
})
```

:::

React 的写法和全部选项见 [conventions() 选项](/reference/vite/conventions#i18n-images)，目录或文件名写错时的报错见 [处理 Vite 报错](./vite/fixing#i18n-images)，设计理由见 [架构决策](/design/decisions/i18n-images)。

## 用 ESLint 检查类名 {#lint}

Tailwind 对写错的类名什么都不生成，也不报错。在 `eslint.config.ts` 里加上 `tailwind`，由 ESLint 报出来：

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({
  tsconfigRootDir: import.meta.dirname,
  vue: true,
  tailwind: { entryPoint: 'src/style.css' }, // [!code ++]
})
```

`entryPoint` 写 CSS 入口的路径。检查用的插件 `@ruleo/eslint-config` 自带，不用另装。

Vue 模板的 `class` 和 `:class`、React 的 `className`、`clsx()` 和 `cn()` 的参数都会检查。比如这个组件：

```vue
<template>
  <button class="hit-x-1.3" type="button">关闭</button>
  <button class="hit-2 after:absolute" type="button">关闭</button>
  <div class="bg-i18n-baner bg-opacity-50 h-20" />
</template>
```

`pnpm lint` 报出四处：

```
src/components/CloseButton/index.vue
  2:18  error  热区类名 hit-x-1.3 无效：数值的写法同 padding / margin（p-*、m-*），如 hit-x-2、hit-x-[10px]  better-tailwindcss/no-unknown-classes
  3:24  error  同一个元素上不能同时写热区 hit-2 和 after:absolute：热区占用了 ::after。把 after: 的样式移到内层或外层的元素上，或者改用 before:  ruleo/no-hit-area-after
  4:15  error  多语言图片类名 bg-i18n-baner 无效：bg-i18n- 后面写图片目录 <语言>/ 下的文件名（不含扩展名，子目录用 - 连接），可用的名字见生成的 i18n-images.css；新加的图片在 pnpm dev 运行时自动生成，没开 dev 时运行一次 pnpm dev 或 pnpm build  better-tailwindcss/no-unknown-classes
  4:29  error  Class "bg-opacity-50" is deprecated. Check the tailwindcss documentation for more information: https://tailwindcss.com/docs/upgrade-guide#removed-deprecated-utilities  better-tailwindcss/no-deprecated-classes
```

### 检查哪些 {#lint-rules}

| 规则                                                | 查什么                                                                | 自动修复 |
| --------------------------------------------------- | --------------------------------------------------------------------- | -------- |
| `better-tailwindcss/no-unknown-classes`             | `hit-*` 写错，`bg-i18n-*` 的名字不存在                                | —        |
| `ruleo/no-hit-area-after`                           | 热区和 `after:` 写在同一个元素上                                      | —        |
| `better-tailwindcss/no-concatenated-classes`        | 拼接的类名（`` `hit-x-${size}` ``），Tailwind 扫描不到                | —        |
| `better-tailwindcss/no-deprecated-classes`          | v3 的旧类名：改了名的（`flex-shrink-0`）、已删除的（`bg-opacity-50`） | 改名的能 |
| `better-tailwindcss/enforce-canonical-classes`      | 统一成规范写法：`w-4 h-4` → `size-4`、`!flex` → `flex!`               | 能       |
| `better-tailwindcss/no-duplicate-classes`           | 重复的类名                                                            | 能       |
| `better-tailwindcss/no-unnecessary-whitespace`      | 类名字符串里多余的空格                                                | 能       |
| `better-tailwindcss/enforce-consistent-class-order` | 类名按 Tailwind 官方的顺序排列（和官方的 Prettier 插件一致）          | 能       |

检查是静态的：从变量、props 传进来的类名查不到。

::: info 为什么写错的类名只查 `hit-*` 和 `bg-i18n-*`
全部类名都查的话，Vue 组件 `<style>` 里自己定义的类、第三方组件库的类都会被报成未知。只查这两种的代价是普通 Tailwind 类名写错（如 `text-gray-450`）不会报。详见 [架构决策](/design/decisions/tailwind-utilities#revision-lint-narrow)。
:::

::: details 没写错的热区类名（如 `hit-x-3`）也报错
提示「Tailwind 生成不出这个类，检查 CSS 入口有没有引入 @ruleo/tailwind-utilities」时，是 CSS 入口里漏了 `@import '@ruleo/tailwind-utilities'`。这时热区在页面上同样不生效：ESLint 和构建用的是同一个 CSS 入口。
:::

::: details 重复的报错和 lint 耗时

v3 改了名的类（如 `flex-shrink-0`）会被 `no-deprecated-classes` 和 `enforce-canonical-classes` 各报一次，两边的修复结果相同。

这些规则会让没有缓存的完整 lint（如 CI、第一次运行）变慢：实测 1000 个组件文件，不开约 1 秒，全部开启约 36～43 秒。日常开发影响不大：ESLint 缓存会跳过没改动的文件，提交时的 Git hooks 只检查暂存的文件，编辑器一次只检查一个文件。数据和取舍见 [架构决策](/design/decisions/tailwind-utilities#revision-lint-more)。

:::

## 告诉 agent 怎么用 {#agents}

agent 不认识这些新增的类名。用模板创建的项目，热区的用法在 `docs/styling.md` 里；其他项目把下面这段放进 `CLAUDE.md` 或 `AGENTS.md`：

```md
## Tailwind 工具类（@ruleo/tailwind-utilities）

- 热区（扩大点击范围，不改变布局）：`hit-x-<n>` 左右、`hit-y-<n>` 上下、`hit-<n>` 四周，
  数值和 `px-*` 同一套刻度，任意长度写 `hit-x-[10px]`
- 不需要另外写 `relative`，工具类会补上；元素已经是 `absolute` / `fixed` / `sticky` 时保留原本的定位。不要在同一个元素上写 `static`
- 加热区的元素自己不能带 `overflow-hidden`、`truncate`、`line-clamp-*`（会把热区整个裁掉），要截断的文字放进里面的元素，或者把热区加在外层
- 不要写 `hit-*!`（important 会让补上的 `relative` 压过元素原本的定位）；CSS 变量写 `hit-x-(length:--gap)`，1px 写 `hit-x-[1px]`（`hit-x-(--gap)`、`hit-x-px` 不生成 CSS）
- 热区占用元素的 `::after`，同一个元素上不要再写 `after:` 开头的类（`ruleo/no-hit-area-after` 会报错）
- 类名必须写完整，不要拼接；热区数值写错 Tailwind 不会报错，跑 lint 才能发现
- 类名顺序不用手动排，`pnpm lint:fix`、保存和提交时会按 Tailwind 官方的顺序自动排好
- 用 Tailwind v4 的写法：`shrink-0` 而不是 `flex-shrink-0`，透明度写 `bg-black/50` 而不是 `bg-opacity-50`，important 写在末尾（`flex!`）
- 调试时临时加 `debug-hit` 看热区范围，提交前删掉

## 多语言图片（@ruleo/vite-config 的 i18nImages）

- 每种语言不同的图片放在 `src/assets/i18n/<语言>/<名字>.png`（语言目录名同 `<html lang>`，文件名用小写字母、数字和 -），
  `pnpm dev` 运行时增删图片会自动重新生成 `src/i18n-images.css` 和 `src/i18n-images.ts`（不要手改，要提交）
- 背景图写 `bg-i18n-<名字>`，不要把语言或路径拼进类名；切换语言时同步改 `<html lang>`
- `<img>` 写 `:src="i18nImage('<名字>', 当前语言)"`（React 是 `src={i18nImage(...)}`），从 `@/i18n-images` 引入
- 某个语言缺图时会显示默认语言的图；名字写错时 lint（`bg-i18n-*`）和类型检查（`i18nImage`）会报错
```

## 常见问题 {#faq}

::: details 加了热区，热区跑到别处去了，或者整页都点不动
元素上写了 `static`（或 `md:static` 这类带 variant 的写法）。热区是元素的 `::after`，元素不是定位元素时，它对齐到最近的定位祖先，没有时对齐整个页面。去掉 `static` 即可，临时加 `debug-hit` 能看到热区画在了哪里。
:::

::: details 写了类名但没有任何效果
Tailwind 对认不出的写法什么都不生成，也不报错。开了 [ESLint 检查](#lint) 时这些写法会直接报错，没开时对照下面几条：

- 数值要是 0.25 的倍数：`hit-x-1.5` 可以，`hit-x-1.3` 不生成
- 任意值要是长度：`hit-x-[10px]` 可以，`hit-x-[red]` 不生成
- CSS 变量要标明是长度：`hit-x-(length:--gap)` 可以，`hit-x-(--gap)`、`hit-x-[var(--gap)]` 不生成
- 没有 `hit-x-px`，1px 写 `hit-x-[1px]`
- 类名要写完整，拼接的类名（`` `hit-x-${size}` ``）扫描不到
- CSS 入口里要有 `@import '@ruleo/tailwind-utilities'`

:::

::: details 热区只有一部分能点

- 元素自己有 `overflow: hidden`（`truncate`、`line-clamp-*` 也是）：热区整个被裁掉，只剩元素本身能点。把截断放进里面的元素，或者把热区加在外层
- 祖先元素有 `overflow: hidden`（或 `auto`、`scroll`），超出它的部分被裁掉了
- 热区伸进了一个后面的、定位的兄弟元素里：定位元素按文档顺序叠放，后面的盖住前面的。两个热区挨得太近时，减小扩展量

:::

::: details 加了热区，元素自己的位置变了

- 写成了 `hit-x-2!`：important 让补上的 `relative` 也带上 `!important`，压过了元素的 `absolute` 等定位类。去掉 `!`
- 元素的 `position` 写在 `@layer components` 里，被热区补上的 `relative` 盖过了：layer 的先后比优先级先比较。把那条样式移出 layer，或者在元素上直接写 `absolute` 等定位类

:::

### 元素里的下拉框、提示框层级不对了 {#stacking}

用了热区的元素会变成独立的层叠上下文，里面子元素的 `z-index` 只在元素内部比较。热区适合图标、小按钮这类没有弹出内容的元素。需要弹层时，把弹层渲染到元素外面（如 portal、`Teleport`），或者把热区加在里面更小的那个可点元素上。
