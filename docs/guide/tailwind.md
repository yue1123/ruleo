# 接入 Tailwind 工具类

`@ruleo/tailwind-config` 是一份给 Tailwind CSS v4 用的 CSS，补上项目里反复要写、手写又容易出错的几个工具类。React 和 Vue 项目用法相同：工具类写在 `className` / `class` 里，与框架无关。

目前提供：

| 功能 | 类名                                       | 参考                                 |
| ---- | ------------------------------------------ | ------------------------------------ |
| 热区 | `hit-x-*`、`hit-y-*`、`hit-*`、`debug-hit` | [热区](/reference/tailwind/hit-area) |

另外，多语言背景图的 `bg-i18n-*` 由 `@ruleo/vite-config` 按图片目录生成，见下面的 [多语言图片](#i18n-images)。

为什么做成一份 CSS 而不是 JS 插件、为什么这样命名，见 [架构决策：Tailwind 工具类](/design/decisions/tailwind-config)。

## 接入项目 {#setup}

前提：项目已经按 Tailwind 官方文档接好了 v4（Vite 项目用 `@tailwindcss/vite`）。

1. 安装：

   ```sh
   pnpm add -D @ruleo/tailwind-config
   ```

2. 在引入 Tailwind 的 CSS 文件里（通常是 `src/style.css` 或 `src/index.css`），紧跟着 `@import "tailwindcss"` 引入本包：

   ```css
   @import 'tailwindcss';
   @import '@ruleo/tailwind-config';
   ```

不需要改 Vite 配置。编辑器装了 Tailwind CSS IntelliSense 时，`hit-x-` 等类名会出现在补全里。

## 多语言图片 {#i18n-images}

每种语言换一张背景图或 `<img>` 时，不要把语言拼进类名或路径：拼接的类名 Tailwind 不生成 CSS。改为按语言放图片，由 `@ruleo/vite-config` 的 `conventions({ i18nImages })` 生成固定的类名：

1. 图片放进 `src/assets/i18n/<语言>/`，语言目录名用 `<html lang>` 的写法：`src/assets/i18n/zh/banner.png`、`src/assets/i18n/en/banner.png`
2. 默认语言是 `zh`（`:root` 上用它的图，其他语言缺图时回退到它）；主语言不是中文时在 `vite.config.ts` 里改：`conventions({ i18nImages: { defaultLang: 'en' } })`
3. 运行 `pnpm dev`，生成 `src/i18n-images.css` 和 `src/i18n-images.ts`（都要提交），在 Tailwind 的 CSS 入口里引入前者：

   ```css
   @import 'tailwindcss';
   @import '@ruleo/tailwind-config';
   @import './i18n-images.css';
   ```

4. 背景图写 `bg-i18n-banner`，切换语言时同步改 `<html lang>`；`<img>` 写 `i18nImage('banner', 当前语言)`

某个语言缺图时显示默认语言的图。生成的内容、匹配规则和选项见 [约定详解](/reference/vite/conventions#i18n-images)，为什么这样设计见 [架构决策](/design/decisions/i18n-images)。

## 用 ESLint 检查类名 {#lint}

热区类名写错（如 `hit-x-1.3`）时 Tailwind 什么都不生成，也不报错。项目用 `@ruleo/eslint-config` 时，在 `eslint.config.ts` 里加上 `tailwind`，告诉它引入 Tailwind 的 CSS 文件在哪：

```ts
import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({
  tsconfigRootDir: import.meta.dirname,
  react: true,
  tailwind: { entryPoint: 'src/style.css' },
})
```

ESLint 会加载这个 CSS 文件，用 Tailwind 自己判断类名。React 的 `className`、Vue 模板的 `class` / `:class`、`clsx()` / `cn()` 的参数都会检查：

```
src/CloseButton.tsx
  4:26  error  热区类名 hit-x-1.3 无效：数值的写法同 padding / margin（p-*、m-*），如 hit-x-2、hit-x-[10px]   better-tailwindcss/no-unknown-classes
  5:32  error  同一个元素上不能同时写热区 hit-2 和 after:absolute：热区占用了 ::after。把 after: 的样式移到内层或外层的元素上，或者改用 before:   ruleo/no-hit-area-after
  5:47  error  同一个元素上不能同时写热区 hit-2 和 after:bg-red-500：热区占用了 ::after。把 after: 的样式移到内层或外层的元素上，或者改用 before:   ruleo/no-hit-area-after
  6:27  error  Concatenated classes may be purged by Tailwind CSS. Avoid dynamic class construction   better-tailwindcss/no-concatenated-classes
  7:24  error  Deprecated class detected. Replace "flex-shrink-0" with "shrink-0"   better-tailwindcss/no-deprecated-classes
  7:24  error  The class: "flex-shrink-0" can be simplified to "shrink-0"   better-tailwindcss/enforce-canonical-classes
  7:38  error  Class "bg-opacity-50" is deprecated. Check the tailwindcss documentation for more information: https://tailwindcss.com/docs/upgrade-guide#removed-deprecated-utilities  better-tailwindcss/no-deprecated-classes
  7:52  error  The classes: "w-4, h-4" can be simplified to "size-4"   better-tailwindcss/enforce-canonical-classes
  7:56  error  The classes: "w-4, h-4" can be simplified to "size-4"   better-tailwindcss/enforce-canonical-classes
```

| 规则                                           | 查什么                                                                                                                           | 自动修复                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `better-tailwindcss/no-unknown-classes`        | 热区类名 `hit-*` 写错：数值不是 0.25 的倍数（`hit-x-1.3`）、任意值不是长度（`hit-x-[red]`）；多语言图片 `bg-i18n-*` 的名字不存在 | —                        |
| `better-tailwindcss/no-concatenated-classes`   | 拼接出来的类名（`` `hit-x-${size}` ``），Tailwind 扫描不到                                                                       | —                        |
| `better-tailwindcss/no-duplicate-classes`      | 重复的类名                                                                                                                       | 能                       |
| `better-tailwindcss/no-deprecated-classes`     | Tailwind v3 的旧类名：改了名的（`flex-shrink-0`）、v4 已删除、写了什么都不生成的（`bg-opacity-50`）                              | 改名的能，删除的要手动改 |
| `better-tailwindcss/enforce-canonical-classes` | 统一成 Tailwind 官方的规范写法：`w-4 h-4` → `size-4`、`p-[0.5rem]` → `p-2`、`!flex` → `flex!`                                    | 能                       |
| `better-tailwindcss/no-unnecessary-whitespace` | 类名字符串里多余的空格：Prettier 不改字符串内容，合并类名后留下的空格靠它清掉                                                    | 能                       |
| `ruleo/no-hit-area-after`                       | 热区和 `after:` 写在同一个元素上，两者抢同一个 `::after`；每个 `after:` 类名各报一次，只标记这个类名                             | —                        |

热区类名写错时，报错直接说怎么改（插件原本只报 `Unknown class detected`）：

| 写法                                  | 报错里的提示                                                                |
| ------------------------------------- | --------------------------------------------------------------------------- |
| `hit-x-1.3`、`hit-y-foo`、`hit-[red]` | 数值的写法同 padding / margin（`p-*`、`m-*`），如 `hit-x-2`、`hit-x-[10px]` |
| `hit-z-2`                             | 方向只有 `hit-x-*`（左右）、`hit-y-*`（上下），四周用 `hit-*`               |

多语言图片的名字写错或图片还没生成时（`apps/vue-playground` 里实际运行得到）：

```
src/App.vue
  57:19  error  多语言图片类名 bg-i18n-bagde 无效：bg-i18n- 后面写图片目录 <语言>/ 下的文件名（不含扩展名，子目录用 - 连接），可用的名字见生成的 i18n-images.css；新加的图片在 pnpm dev 运行时自动生成，没开 dev 时运行一次 pnpm dev 或 pnpm build  better-tailwindcss/no-unknown-classes
```

v3 改了名的类（如 `flex-shrink-0`）会被 `no-deprecated-classes` 和 `enforce-canonical-classes` 各报一次，两边的修复结果相同。能自动修复的问题，`pnpm lint:fix` 或提交时的 Git hooks 会直接改掉。

`no-unknown-classes` **只检查本仓库提供的类名：热区 `hit-*` 和多语言图片 `bg-i18n-*`**，别的类名都不管：普通 Tailwind 类名写错（如 `text-gray-450`）不会报，Vue 组件 `<style>` 里自己定义的类、第三方组件库的类也不会被误报。为什么这样取舍，见 [架构决策](/design/decisions/tailwind-config#revision-lint-narrow)。

所有 `hit-*` 都被报成未知时，是 CSS 入口里没有 `@import '@ruleo/tailwind-config'`：ESLint 和构建用的是同一个入口，这时热区在页面上同样不生效。

检查是静态的，只看写死在代码里的类名字符串：从变量、props 传进来的类名查不到。对 lint 耗时的影响：实测 1000 个组件文件（共 4 万个 `className`，每个 5～8 个类名），不开这些规则约 1 秒，全部开启约 36～43 秒，其中 `enforce-canonical-classes` 一条约占 26 秒（每个文件约 25 毫秒）。日常开发影响不大：ESLint 缓存会跳过没改动的文件，提交时的 Git hooks 只检查暂存的文件，编辑器一次只检查一个文件；没有缓存的完整检查（如 CI、第一次运行）要付出全部耗时。

## 告诉 agent 怎么用 {#agents}

agent 写 Tailwind 很熟，但不认识本包新增的类名。把下面这段放进项目的 `CLAUDE.md`（或 `AGENTS.md`），agent 就知道什么时候用、有什么限制：

```md
## Tailwind 工具类（@ruleo/tailwind-config）

- 热区（扩大点击范围，不改变布局）：`hit-x-<n>` 左右、`hit-y-<n>` 上下、`hit-<n>` 四周，
  数值和 `px-*` 同一套刻度，任意长度写 `hit-x-[10px]`
- 不需要另外写 `relative`，工具类会补上；元素已经是 `absolute` / `fixed` / `sticky` 时保留原本的定位。不要在同一个元素上写 `static`
- 热区占用元素的 `::after`，同一个元素上不要再写 `after:` 开头的类（`ruleo/no-hit-area-after` 会报错）
- 类名必须写完整，不要拼接；热区数值写错 Tailwind 不会报错，跑 lint 才能发现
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

### 加了 `hit-x-*`，热区跑到别处去了，或者整页都点不动 {#not-positioned}

元素上写了 `static`（或 `md:static` 这类带 variant 的写法）。热区是一个 `position: absolute` 的 `::after`，元素不是定位元素时，它对齐到最近的定位祖先，没有时对齐整个页面。去掉 `static` 即可。

临时加 `debug-hit` 能直接看到热区画在了哪里。

### 加了 `hit-x-*`，元素自己的位置变了 {#layer-components}

元素的 `position` 写在 `@layer components` 里。热区补上的 `relative` 在 utilities 层，layer 的先后比优先级先比较，所以它盖过了 components 层的定位。把那条样式移出 layer，或者在元素上直接写 `absolute` 等定位类。

### 热区只有一部分能点 {#clipped}

- 祖先元素有 `overflow: hidden`（或 `auto` / `scroll`），超出它的部分被裁掉了
- 热区伸进了一个**后面的、定位的**兄弟元素里：定位元素按文档顺序叠放，后面的盖住前面的。两个热区挨得太近时，减小扩展量

### 写了类名但没有任何效果 {#no-output}

Tailwind 对认不出的写法什么都不生成，也不报错。开了 [ESLint 检查](#lint) 时，下面这些热区写法都会直接报错；没开时逐条检查：

- spacing 刻度要是 0.25 的倍数：`hit-x-1.5` 可以，`hit-x-1.3` 不生成
- 任意值要是长度：`hit-x-[10px]` 可以，`hit-x-[red]` 不生成
- 类名不能拼接：`` `hit-x-${size}` `` 不会被 Tailwind 扫描到，要写出完整的类名

### 元素里的下拉框、提示框层级不对了 {#stacking}

用了热区的元素会变成独立的层叠上下文（`isolation: isolate`），里面子元素的 `z-index` 只在元素内部比较，不会越过元素和外面的元素比较。热区本来适合图标、小按钮这类没有弹出内容的元素；需要弹层时，把弹层渲染到元素外面（如 portal / `Teleport`），或者把热区加在里面更小的那个可点元素上。
