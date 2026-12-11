# 样式检查：stylelint，继承官方 recommended

- 状态：已采纳（2026-11-24 确认与旧版共享配置的差异）
- 日期：2026-11-15

## 背景

ESLint / oxlint 只管脚本，样式文件（`.css`、`.scss`、`.vue` 的 `<style>`）没有检查。`@ruleo/lefthook-config` 已经会在提交时对暂存的样式文件运行 `stylelint --fix`，但缺一份共享的规则。

此前有一份旧的共享配置（`@nexus/config-stylelint`，stylelint 16）：手抄的 recommended 规则、对所有文件都用 SCSS 语法、按是否装了 Prettier 二选一启用格式规则、一份属性顺序，以及一条自定义规则 `customize/media-prefers-reduced-motion`。新包以它为基础，迁到 stylelint 18 和本仓库的约定。

## 决策

规则在 `configs/stylelint-config/`（`@ruleo/stylelint-config`），使用方 `export default defineConfig()`：

- **基础规则直接继承官方预设**，不再手抄：`stylelint-config-recommended` / `-recommended-scss` / `-recommended-vue/scss` / `stylelint-config-html`，升级时跟着官方走
- **按扩展名指定语法**：`.css` 用标准 CSS 解析，`.scss` 用 postcss-scss，`.vue` 和 HTML 类文件（`.html`、`.astro`、`.svelte` 等）用 postcss-html；`.vue` 的 `<style>` 按 SCSS 规则检查，`<style lang="scss">` 也能用
- **不含格式规则**：和 ESLint 配置一致，格式交给 Prettier（去掉旧版的 @stylistic / stylelint-prettier）
- **属性顺序**沿用旧版的分组（`stylelint-order`，可自动修复）
- **`ruleo/media-prefers-reduced-motion` 默认开启，级别是警告（2026-11-24 修订，原先是错误）**：只提醒、不让检查失败，存量项目里报得多，也不是每个动效都要关；TS 重写，不再引用 stylelint 内部文件；用了 `transition` / `animation` 的选择器要在 `@media (prefers-reduced-motion: reduce)` 里关掉，可自动修复
- 外部模块在 `src/modules.ts` 里从本包位置解析成绝对路径：使用方用 pnpm 时，这些预设和插件不会提升到项目根目录，写包名 stylelint 找不到
- **内置放行 Tailwind，不设开关（2026-11-24 修订，原先要使用方自己在 `overrides` 里放行）**：官方预设不认识 Tailwind 的 `@` 规则和函数，`@theme`、`@utility`、`--spacing()` 都报错，`@ruleo/tailwind-utilities` 和多语言图片生成的 CSS 一接上就过不了检查。放行的是 v4 的指令和函数，加上 v3 的 `@tailwind`、`@screen`（[兼容档](./browser-tiers) 用 v3），以及 `@utility` / `@variant` / `@custom-variant` 里的 `&`。不设开关：没用 Tailwind 的项目不会写这些 `@` 规则，放行对它们没有影响，使用方也少记一个选项。`@utility` 里用多行 `--value()` 给自定义属性兜底仍然报 `declaration-block-no-duplicate-custom-properties`：那条规则只能按属性名放行，分不出值里有没有 `--value()`
- **对官方规则的调整（2026-11-24）**：关闭 `font-family-no-missing-generic-family-keyword`（图标字体只写自己的字体名）；暂时关闭 `property-no-deprecated`、`declaration-property-value-keyword-no-deprecated`，它们要求的替代写法超出 [兼容档](./browser-tiers) 的浏览器版本，兼容档定下来后再决定；`selector-no-deprecated` 只报错不修复（`disableFix`）；关闭 `no-descending-specificity`（报的是源码顺序的可读性，不是 bug）；`no-duplicate-selectors` 在 `.scss` / `.vue` 也打开（官方 SCSS 预设关掉它的理由是嵌套下误报多，实测常见嵌套写法下 `.scss` 和 `.css` 的结果完全相同）。原则是**自动修复不能改变样式的行为**：提交时 Git hooks 带 `--fix` 运行并重新暂存，修复结果不经过人看。会把 `:-webkit-any()` 换成 `:is()`、把 `overflow: overlay` 换成 `auto` 这类修复，都会悄悄改变兼容性或表现
- **`defineConfig` 只接受一个选项对象**，字段沿用 stylelint 原生的名字和含义（`rules`、`overrides`、`ignoreFiles`、`extends`、`plugins`），没有照搬 `@ruleo/eslint-config` 的 `defineConfig(options, ...userConfigs)`，原因见下文

## 原因

- 旧版的手抄列表停在 v14，之后官方新增了十几条检查（废弃属性、非法选择器、未知属性值等），手抄就要一直手动对照
- 旧版对 `.css` 也用 SCSS 语法，`.css` 里的未知 at-rule、非法媒体查询都查不出来
- 自定义规则深引用了 `stylelint/lib/utils/*`，不是公开 API，升级随时会坏

### 为什么 `defineConfig` 的写法和 ESLint 不一样

考虑过对齐成 ESLint 的形状（第一个参数放开关和 `ignores`，规则写在后面追加的 config 里，`{ files, rules }` 自动转成 `overrides`），减少两份配置之间的学习成本。最后没有对齐：

- **stylelint 没有需要放进第一个参数的东西**：ESLint 的第一个参数放的是 `tsconfigRootDir` 和 `react` / `vue` 开关，stylelint 按扩展名自动生效，两者都不需要。对齐以后，第一个参数就只剩下一个 `ignores`
- **按文件放宽规则在样式里不常见**：ESLint 几乎每个项目都要给测试、配置文件单独放宽，样式文件之间差别小，常见的只有 CSS Modules、覆盖组件库样式的文件等少数场景。为低频场景加一层 `files` → `overrides` 的隐式转换不划算
- **原生写法对人和 AI 都更好懂**：字段名和含义与 stylelint 官方文档一致，熟悉 stylelint 的人、AI 已有的 stylelint 知识都能直接用。改成两段式之后，按原生习惯写的 `defineConfig({ rules })` 会被静默忽略（`stylelint.config.ts` 由 stylelint 直接加载，不经过类型检查），还得另加运行时校验才能报出来

代价是两个包的自定义写法不同：ESLint 写 `defineConfig({ tsconfigRootDir, ignores }, { rules })`，stylelint 写 `defineConfig({ ignoreFiles, rules })`，使用方要分别记。

## 代价与约束

- 与旧版共享配置的差异（2026-11-24 逐条确认）：除了 Tailwind 比旧版放行得更多，其余都按官方的来，没有改回旧版行为。`.css` 不再按 SCSS 解析，在 `.css` 里写了 SCSS 语法的存量项目要把文件改成 `.scss`；官方新增的合法性检查（尤其是 `declaration-property-value-no-unknown`）会查出存量代码里拼错和非标准的值。逐条差异见 [规则集：与旧版的差异](/reference/stylelint/ruleset#legacy)，原先的对照记录和测试已删除
- 属性顺序的自动修复会把写在简写前面的单边属性挪到后面（`margin-top: 0; margin: 10px;` → `margin: 10px; margin-top: 0;`），改变生效的值；原本能报出它的 `declaration-block-no-shorthand-property-overrides` 在修复之后就看不到了（stylelint 先执行插件规则）。考虑过包一层顺序规则、遇到简写覆盖时不排序，决定接受：写法本身就容易出错，文档里提醒
- 作用于同一处的成对属性（物理 / 逻辑属性，如 `width` / `inline-size`；旧名 / 标准名，如 `grid-gap` / `gap`）按「物理属性、旧名在前」排列（2026-12-09 修订，原先逻辑属性排在物理属性前面），保住「先写兼容写法、再用新写法覆盖」的效果。反过来写（新写法在前，如 `inline-size: 50px; width: 100px;`）时修复会改变生效的值：固定的顺序只能保住一种先后，考虑过包一层顺序规则、遇到成对属性时不排序，决定接受（2026-12-10 确认）：这种写法本身没有意义，文档里提醒
- 减弱动态效果改成警告后，提交时仍会被自动补上 `@media` 块：hooks 带 `--fix --max-warnings=0` 运行，能修的直接修掉。补上的代码只影响开启了减弱动态效果的用户，是规则想要的结果
- 默认开启的减弱动态效果规则在存量项目里会报很多警告，嫌干扰可以 `rules: { 'ruleo/media-prefers-reduced-motion': null }` 关掉
- 暂不支持 Less（lefthook 会把 `.less` 交给 stylelint，按标准 CSS 解析会报语法错误）
- 自定义规则把嵌套按 Sass 的方式展开成平铺选择器再比较（`.a { &:hover {} }` 等同 `.a:hover`），媒体查询用 stylelint 同款的解析器判断 `not` 的范围；`:is()` 等不做语义上的等价判断
- 自定义规则只能看到当前文件：全局重置（reduce 里的 `*` 选择器）写在同一文件时自动识别，写在其他文件时整条规则没有意义，由使用方关闭
