# Stylelint 规则集的构成

## 规则怎么叠起来 {#compose}

`defineConfig()` 按下面的顺序组合配置，后面的覆盖前面的：

```mermaid
flowchart LR
  base[官方预设<br/>按文件类型] --> tailwind[放行 Tailwind] --> order[属性顺序] --> project[本项目的规则<br/>减弱动态效果、调整官方规则] --> user[你在 defineConfig<br/>里写的设置]
```

1. **官方预设**：直接继承 stylelint 官方的 recommended 系列，不手抄规则列表，升级预设版本就能拿到新增的检查
2. **放行 Tailwind**：Tailwind 的 `@` 规则和函数，见 [常见问题：Tailwind](/guide/stylelint/faq#tailwind)
3. **属性顺序**：stylelint-order 的 `order/properties-order`
4. **本项目的规则**：[减弱动态效果](./reduced-motion)（警告），以及对官方规则的几处 [调整](#adjustments)
5. **你的设置**：见 [定制规则](/guide/stylelint/customize)

都只管「写错了」和「顺序」，不含格式规则（缩进、空格、引号），格式交给 Prettier。

## 每类文件用什么 {#file-types}

| 文件                                            | 解析                                        | 预设                                    |
| ----------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| `.css`                                          | 标准 CSS                                    | `stylelint-config-recommended`          |
| `.scss`                                         | postcss-scss                                | `stylelint-config-recommended-scss`     |
| `.vue`                                          | postcss-html 提取 `<style>`，按 `lang` 解析 | `stylelint-config-recommended-vue/scss` |
| `.html`、`.astro`、`.svelte`、`.php`、`.xml` 等 | postcss-html 提取 `<style>`，标准 CSS       | `stylelint-config-recommended`          |

几点说明：

- **`.css` 不按 SCSS 解析**：在 `.css` 里写 `@mixin`、`//` 注释会报错（`$变量` 只有写在 `calc()` 里才报）。反过来，`.css` 里写错的 `@` 规则、非法的媒体查询都能查出来
- **`.vue` 用 SCSS 那套规则**：`<style>` 和 `<style lang="scss">` 都能检查，没写 `lang` 的按标准 CSS 解析（`//` 注释会报错）。Vue 的 `:deep()`、`:global()`、`:slotted()`、`v-bind()` 已放行。`<style lang="less">` 不检查，见 [常见问题](/guide/stylelint/faq#less)
- **SCSS 关掉了几条核心规则**：`at-rule-no-unknown`、`comment-no-empty` 换成了 `scss/` 版本；`declaration-property-value-no-unknown` 关掉了，拼错的属性值和函数名查不出来。官方 SCSS 预设还关掉了 `no-duplicate-selectors`，共享包重新打开了它，见 [对官方规则的调整](#adjustments)

每类文件实际生效的完整规则列表，在本包的规则快照里：`packages/stylelint-config/test/__snapshots__/rules.<类型>.txt`。也可以对具体文件运行 `pnpm exec stylelint --print-config <文件>` 查看。

## 对官方规则的调整 {#adjustments}

| 规则                                                                         | 调整                    | 原因                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `font-family-no-missing-generic-family-keyword`                              | 关闭                    | iconfont 一类图标字体只写自己的字体名，补通用字体族没有意义                                                                                                   |
| `property-no-deprecated`、`declaration-property-value-keyword-no-deprecated` | 暂时关闭                | 替代写法要求的浏览器版本比 [兼容档](/design/decisions/browser-tiers)（Chrome 69）高，如 `word-break: break-word` 的替代写法要 Chrome 80。兼容档定下来后再决定 |
| `no-descending-specificity`                                                  | 关闭                    | 报的是源码顺序的可读性（先写 `.card a` 再写 `a`），不是 bug；组件样式、BEM 写法里很常见，改起来收益小                                                         |
| `no-duplicate-selectors`                                                     | `.scss` / `.vue` 也打开 | 官方 SCSS 预设关掉了它，实测嵌套展开后照样查得准，三类文件保持一致                                                                                            |
| `selector-no-deprecated`                                                     | 只报错，不修复          | 自动修复会把 `:-webkit-any()` 换成 `:is()`，要求的浏览器版本更高。提交时的自动修复不经过人看，不能悄悄改变兼容性                                              |

## 属性顺序 {#order}

属性按 16 组排列，组内也有固定顺序，`--fix` 会自动排好：

| 分组                      | 例子                                                             |
| ------------------------- | ---------------------------------------------------------------- |
| CSS Modules 组合 / 重置   | `composes`、`all`                                                |
| 定位                      | `position`、`inset`、`top`、`z-index`                            |
| 显示                      | `box-sizing`、`display`                                          |
| Flex / Grid / 间距 / 对齐 | `flex`、`grid-template-columns`、`gap`、`align-items`、`order`   |
| 盒模型                    | `width`、`height`、`padding`、`margin`、`overflow`               |
| 文字                      | `font`、`line-height`、`color`、`text-align`、`white-space`      |
| 交互                      | `appearance`、`cursor`、`pointer-events`、`user-select`          |
| 背景与边框                | `background`、`border`、`border-radius`、`box-shadow`、`opacity` |
| 遮罩 / SVG                | `mask`、`fill`、`stroke`                                         |
| 过渡与动画                | `transition`、`transform`、`animation`、`will-change`            |

读样式时先看清元素在哪、多大，再看长什么样，最后看怎么动。

作用于同一处的两种写法排在一起时，**物理属性、旧名、带前缀的写法在前，逻辑属性、标准名在后**：`width` → `inline-size`，`margin-left` → `margin-inline-start`，`top` → `inset-block`，`grid-gap` → `gap`，`word-wrap` → `overflow-wrap`，`-ms-overflow-x` → `overflow-x`。两条都写时后写的生效，先写兼容写法、再用新写法覆盖是常见的写法，按这个顺序排，`--fix` 不会改变它的效果。

::: warning 单边属性写在简写前面、新写法写在兼容写法前面时，自动修复会改变样式
`margin-top: 0; margin: 10px;` 会被排成 `margin: 10px; margin-top: 0;`，`margin-top` 生效的值从 10px 变成 0。不带 `--fix` 时 `declaration-block-no-shorthand-property-overrides` 会报出这种写法，但自动修复先把顺序排好了，这条检查就看不到了，提交时的自动修复也一样。这是已知并接受的行为：写简写覆盖单边属性本身就容易出错，按顺序先写简写再写单边属性即可。

同样的情况也出现在反过来写的成对属性上：`inline-size: 50px; width: 100px;`（新写法在前、兼容写法在后）会被排成 `width: 100px; inline-size: 50px;`，生效的值从 100px 变成 50px。这也是已知并接受的行为：任何固定的顺序都只能保住其中一种先后，这里保住的是常见的「先兼容、后新写法」；先写新写法再用兼容写法覆盖它没有意义，同一处只写一种写法，或按「先兼容、后新写法」的顺序写即可。
:::

没列出的属性（包括拼错的属性名）不检查位置，`--fix` 会把它们排到最后。

分组沿用旧版共享配置，来源是 [stylelint-config-recess-order](https://github.com/stormwarning/stylelint-config-recess-order) 的分组。完整列表见 `packages/stylelint-config/src/configs/order.ts`。

## 与旧版共享配置的差异 {#legacy}

这套配置由旧的 `@nexus/config-stylelint` 迁移而来。旧版手抄了一份 stylelint 14 时代的 recommended 规则，现在直接继承官方预设，下面这些地方和旧版不同（2026-11-24 逐条确认，都按官方的来，只有 Tailwind 比旧版放行得更多）：

- **`.css` 不再按 SCSS 解析**：旧版对所有文件都用 SCSS 语法。现在 `.css` 里写 `@mixin`、`//` 注释会报错，要写 SCSS 就把文件改成 `.scss`
- **官方新增的检查**：已废弃的选择器和 `@` 规则、非法的 `@` 规则 / 选择器 / 属性值（如 `declaration-property-value-no-unknown`），旧版都没有。存量代码里拼错的值、非标准值会被查出来。已废弃的属性和值也是官方新增的，目前暂时关着，见 [对官方规则的调整](#adjustments)
- **`.css` 去掉了 `color-no-invalid-hex`、`unit-no-unknown`、`function-linear-gradient-no-nonstandard-direction`**：它们查的问题 `declaration-property-value-no-unknown` 都能查到
- **`string-no-newline` 放宽**：`@` 规则的参数和属性值里允许字符串换行，CSS 规范允许这两处用转义换行
- **`no-descending-specificity` 全部关掉**（旧版开着），`no-duplicate-selectors` 三类文件都开，见 [对官方规则的调整](#adjustments)
- **`.vue` 不再检查未知函数**（旧版开着并放行 `v-bind()`）：`.vue` 按 SCSS 规则检查，SCSS 自定义的函数它认不出来
- **Tailwind**：旧版只放行 v3 的 `@tailwind`，现在放行 v3 / v4 的 `@` 规则和函数，见 [常见问题：Tailwind](/guide/stylelint/faq#tailwind)
- **格式规则去掉了**（旧版的 @stylistic / stylelint-prettier），交给 Prettier
