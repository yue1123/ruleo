# 常见问题

## 接入时 {#setup}

### 加载 `stylelint.config.ts` 失败

stylelint 用 Node 自带的类型擦除加载 TypeScript 配置，需要 Node 22.18 及以上。Node 版本较低时，把配置文件改成 `stylelint.config.mjs`，内容不变。

### `.vue` 里的样式在编辑器里没有提示，命令行能报出来

VS Code 的 Stylelint 扩展默认只检查 `.css`。在 `.vscode/settings.json` 里加上 `"stylelint.validate": ["css", "scss", "vue", "html"]`，见 [接入项目：编辑器](./setup#editor)。

## 用了某种写法 {#syntax}

### Tailwind 的 `@tailwind`、`@apply`、`@theme` 报错 {#tailwind}

官方预设不认识 Tailwind 的 `@` 规则：`@tailwind` 报 `at-rule-no-unknown`，`@apply flex` 报 `at-rule-prelude-no-invalid`。用了 Tailwind 的项目，把它们加进放行列表：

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
  rules: {
    'at-rule-no-unknown': [true, { ignoreAtRules: TAILWIND_AT_RULES }],
    'at-rule-prelude-no-invalid': [true, { ignoreAtRules: ['media', ...TAILWIND_AT_RULES] }],
  },
  overrides: [
    {
      // .scss 和 .vue 上 at-rule-no-unknown 换成了 scss/ 版本，要单独放行；.css 上由上面的核心规则处理
      files: ['**/*.scss', '**/*.vue'],
      rules: { 'scss/at-rule-no-unknown': [true, { ignoreAtRules: TAILWIND_AT_RULES }] },
    },
  ],
})
```

`at-rule-prelude-no-invalid` 的列表里要保留 `media`：这是官方预设原有的设置，覆盖时不写就丢了。

### 用了 Less {#less}

本包没有 Less 的解析器：

- **单独的 `.less` 文件**按标准 CSS 解析。普通写法照常检查；用到 mixin 调用（`.mixin();`）这类 Less 特有的语法时报 `CssSyntaxError`，整个文件的其他问题也不再报出来
- **`.vue` 里的 `<style lang="less">` 不检查**，也不会有任何提示，连拼错的属性名都不报

Less 项目暂时不适合用这套配置。接入了 Git hooks 的话，提交 `.less` 文件时也会触发 stylelint。

### `.css` 里写 SCSS 语法报错

`.css` 按标准 CSS 解析，`$变量`、`@mixin`、`//` 注释都会报错。用了 SCSS 语法的文件，扩展名改成 `.scss`。

## 减弱动态效果 {#reduced-motion}

### 全局样式里已经统一关掉了动画，还是到处报错

全局重置和报错的文件在同一个文件里时，规则能识别；写在另一个文件里时，stylelint 一次只看一个文件，识别不了。这种情况直接关掉这条规则，见 [减弱动态效果：全局重置](./reduced-motion#global-reset)。

### 在 reduce 里关掉了，还是报错

多半是选择器和原规则对不上。规则把嵌套展开成平铺写法再比较，空格、注释、嵌套还是平铺都不影响，但选择器本身要一致：比如原规则是 `.card .title`，reduce 里只写了 `.title`，就不算。最省事的办法是运行 `--fix`，让它在原规则旁边补。见 [减弱动态效果：局限](./reduced-motion#limits)。

## 编辑器里看到的和命令行不一样 {#editor}

- 改了 `stylelint.config.ts` 或升级了依赖后，运行命令「Stylelint: Restart Stylelint Server」
- 确认扩展用的是项目里的 stylelint（18 及以上），而不是扩展自带的旧版本
