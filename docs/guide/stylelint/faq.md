# Stylelint 常见问题

## Tailwind 的写法会不会报错 {#tailwind}

不会，共享包已经放行了 Tailwind 的 `@` 规则和函数，`.css`、`.scss`、`.vue` 里都一样，不用自己配置：

- v4 的 `@theme`、`@utility`、`@variant`、`@custom-variant`、`@source`、`@plugin`、`@config`、`@reference`、`@apply`
- v3 的 `@tailwind`、`@screen`（兼容档用 v3）
- 属性值里的 `--spacing()`、`--alpha()`、`theme()`
- `@utility`、`@variant`、`@custom-variant` 里的 `&`

[多语言图片](/guide/tailwind#i18n-images) 生成的 `src/i18n-images.css` 也能直接通过检查。拼错的 `@` 规则（如 `@utilty`）照样会报错。

只有一种写法还会报：`@utility` 里用多行 `--value()` 给**自定义属性**兜底。

```css
@utility tab-* {
  --tab: --value(integer);
  --tab: --value([integer]);
  tab-size: var(--tab);
}
```

```
src/style.css
  3:3  ✖  Duplicate custom property "--tab"  declaration-block-no-duplicate-custom-properties
```

普通属性（`tab-size: --value(integer); tab-size: --value([integer]);`）不报。这条规则只能按属性名放行，分不出值里有没有 `--value()`，所以共享包没有放行。能合并成一行就合并（`--value(integer, [integer])`）；合并不了的，在那一行压掉并写明原因：

```css
/* stylelint-disable-next-line declaration-block-no-duplicate-custom-properties -- Tailwind 的 --value() 兜底 */
--tab: --value([integer]);
```

::: details 自己改这几条规则的选项时
`at-rule-no-unknown`、`at-rule-prelude-no-invalid`、`declaration-property-value-no-unknown`、`nesting-selector-no-missing-scoping-root`、`scss/at-rule-no-unknown` 已经带了 Tailwind 的放行列表。在 `rules` 或 `overrides` 里重写这几条的选项，会整个替换掉内置的列表，要把 Tailwind 的部分一起写上。列表见 `packages/stylelint-config/src/configs/tailwind.ts`。
:::

## 用了 Less {#less}

共享包没有 Less 的解析器，Less 项目暂时不适合用这套配置：

- **单独的 `.less` 文件**按标准 CSS 解析。普通写法照常检查；Less 的变量（`@gap: 4px;`）报 `at-rule-no-unknown`；mixin 调用（`.mixin();`）报 `CssSyntaxError`，这个文件的其他问题也不再报出来
- **`.vue` 里的 `<style lang="less">` Stylelint 不检查**，连拼错的属性名都不报。`pnpm lint` 会报 `vue/block-lang`：`<style>` 只允许不写 `lang` 或写 `lang="scss"`

`pnpm lint:style` 的 glob 里没有 `.less`，但 `git commit` 时暂存的 `.less` 文件会被检查。

## `.css` 里写了 SCSS 语法 {#scss-in-css}

`.css` 按标准 CSS 检查：`@mixin`、`@include` 报 `at-rule-no-unknown`，`//` 注释报 `no-invalid-double-slash-comments` 或 `CssSyntaxError`。用了 SCSS 语法的文件，扩展名改成 `.scss`。

`.vue` 同理：没写 `lang` 的 `<style>` 按标准 CSS 解析，要写 SCSS 就加上 `lang="scss"`。

生成的项目没有装 Sass，第一次用 SCSS 要先 `pnpm add -D sass-embedded`。

## 减弱动态效果 {#reduced-motion}

### 全局样式里已经统一关掉了动画，还是到处报错 {#global-reset}

stylelint 一次只看一个文件，看不到别的文件里的全局重置。这种情况直接 [关掉这条规则](./customize#reduced-motion)。

### 在 reduce 里关掉了，还是报错 {#selector-mismatch}

多半是选择器和原规则对不上：原规则是 `.card .title`，reduce 里只写了 `.title`，就不算。最省事的办法是运行 `pnpm lint:style --fix`，让它在原规则旁边补。详见 [减弱动态效果：局限](/reference/stylelint/reduced-motion#limits)。

## 编辑器里没有提示，或和命令行不一样 {#editor}

按 [编辑器设置：编辑器里看到的和命令行不一样](../editor#mismatch) 排查。
