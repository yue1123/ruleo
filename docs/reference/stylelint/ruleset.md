# Stylelint 规则集的构成

## 规则怎么叠起来 {#compose}

`defineConfig()` 按下面的顺序组合配置，后面的覆盖前面的：

```mermaid
flowchart LR
  base[官方预设<br/>按文件类型] --> order[属性顺序] --> project[本项目的规则<br/>减弱动态效果] --> user[你在 defineConfig<br/>里写的设置]
```

1. **官方预设**：直接继承 stylelint 官方的 recommended 系列，不手抄规则列表，升级预设版本就能拿到新增的检查
2. **属性顺序**：stylelint-order 的 `order/properties-order`
3. **本项目的规则**：目前只有 [减弱动态效果](./reduced-motion)
4. **你的设置**：见 [定制规则](/guide/stylelint/customize)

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
- **SCSS 关掉了几条核心规则**：`at-rule-no-unknown`、`comment-no-empty` 换成了 `scss/` 版本；`declaration-property-value-no-unknown` 关掉了，拼错的属性值和函数名查不出来；`no-descending-specificity`、`no-duplicate-selectors` 也关掉了，嵌套写法下 stylelint 对它们的判断不准，误报多

每类文件实际生效的完整规则列表，在本包的规则快照里：`packages/stylelint-config/test/__snapshots__/rules.<类型>.txt`。也可以对具体文件运行 `pnpm exec stylelint --print-config <文件>` 查看。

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

读样式时先看清元素在哪、多大，再看长什么样，最后看怎么动。没列出的属性（包括拼错的属性名）不检查位置，`--fix` 会把它们排到最后。

分组沿用旧版共享配置，来源是 [stylelint-config-recess-order](https://github.com/stormwarning/stylelint-config-recess-order) 的分组。完整列表见 `packages/stylelint-config/src/configs/order.ts`。

## 与旧版共享配置的差异 {#legacy}

这套配置由旧的 `@nexus/config-stylelint` 迁移而来。旧版手抄了一份 stylelint 14 时代的 recommended 规则，现在直接继承官方预设，有一些行为不同，**目前一律按官方的来，还在逐条确认**：

- 官方新增的十几条检查（已废弃的属性和值、非法选择器、未知属性值等），旧版没有
- 旧版对 `.css` 也套了 SCSS 语法和规则
- `.scss` / `.vue` 关掉了 `no-descending-specificity` 和 `no-duplicate-selectors`，旧版开着
- 旧版放行了 Tailwind 的 `@tailwind`，现在需要自己放行，见 [常见问题：Tailwind](/guide/stylelint/faq#tailwind)

逐条的对照记录在 `packages/stylelint-config/src/configs/legacy-differences.ts`。旧版的格式规则（@stylistic / stylelint-prettier）已确认去掉，交给 Prettier。
