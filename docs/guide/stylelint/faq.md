# Stylelint 常见问题

## Tailwind 的 `@theme`、`@utility`、`@apply` 报错 {#tailwind}

官方预设不认识 Tailwind 的 `@` 规则：`.css` 里 `@theme` 报 `at-rule-no-unknown`，`@apply flex` 报 `at-rule-prelude-no-invalid`；`.scss` 和 `.vue` 里 `@theme` 报 `scss/at-rule-no-unknown`。把它们加进放行列表：

```ts
import { defineConfig } from '@ruleo/stylelint-config'

const TAILWIND_AT_RULES = [
  'tailwind',
  'apply',
  'theme',
  'utility',
  'variant',
  'custom-variant',
  'source',
  'plugin',
  'config',
  'reference',
]

export default defineConfig({
  overrides: [
    {
      files: ['**/*.css'],
      rules: {
        'at-rule-no-unknown': [true, { ignoreAtRules: TAILWIND_AT_RULES }],
        'at-rule-prelude-no-invalid': [true, { ignoreAtRules: ['media', ...TAILWIND_AT_RULES] }],
      },
    },
    {
      // .scss 和 .vue 上查未知 @ 规则的是 scss/ 版本
      files: ['**/*.scss', '**/*.vue'],
      rules: { 'scss/at-rule-no-unknown': [true, { ignoreAtRules: TAILWIND_AT_RULES }] },
    },
  ],
})
```

[多语言图片](/guide/tailwind#i18n-images) 生成的 `src/i18n-images.css` 里有 `@utility`，也靠这段配置放行。

::: details 改这段配置前要知道的两点

- **两条核心规则只写给 `.css`**：它们在 `.scss` 和 `.vue` 上本来是关着的，写在顶层的 `rules` 里会被重新打开，SCSS 的 `@use`、`@mixin` 都会报错
- **`at-rule-prelude-no-invalid` 的列表里保留 `media`**：这是官方预设原有的设置，覆盖时不写就丢了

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
