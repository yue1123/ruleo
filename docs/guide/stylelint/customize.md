# 定制 Stylelint 规则

默认规则不改也能用。需要调整时，都写在 `stylelint.config.ts` 的 `defineConfig` 里：

```ts
defineConfig(选项)
```

只有一个选项对象，字段名和含义都与 stylelint 原生配置相同，按 [stylelint 官方文档](https://stylelint.io/user-guide/configure) 写即可。你写的设置排在本包的规则之后，所以能覆盖它们。

| 选项          | 说明                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------- |
| `rules`       | 关闭或调整规则；关闭写 `null`                                                               |
| `ignoreFiles` | 额外忽略的 glob。`dist`、`coverage`，以及脚本、JSON、Markdown、图片等非样式文件已经默认忽略 |
| `overrides`   | 只对一部分文件生效的设置                                                                    |
| `extends`     | 追加的预设：包名、文件路径或配置对象，排在本包的规则之后                                    |
| `plugins`     | 追加的插件                                                                                  |

::: warning 和 ESLint 的写法不一样
ESLint 是 `defineConfig({ tsconfigRootDir, ignores }, { rules })`：第一个参数只放开关，规则写在后面。stylelint 是 `defineConfig({ ignoreFiles, rules })`：规则直接写在唯一的选项对象里，忽略文件的字段叫 `ignoreFiles`，关闭规则写 `null` 而不是 `'off'`。为什么不对齐，见 [架构决策：样式检查](/design/decisions/stylelint#为什么-defineconfig-的写法和-eslint-不一样)。
:::

下面按常见的需求列出写法。

## 改一条规则 {#rules}

```ts
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig({
  rules: {
    // 关闭
    'no-descending-specificity': null,
    // 调整选项
    'selector-class-pattern': ['^[a-z][a-zA-Z0-9]+$', { message: '类名用小驼峰' }],
  },
})
```

`rules` 没有规则名补全。规则名写错时，stylelint 运行时会直接报出来，并给出最接近的规则名：

```
  1:1  ✖  Unknown rule propety-no-unknown. Did you mean property-no-unknown?  propety-no-unknown
```

## 只对一部分文件放宽 {#overrides}

用 `overrides`，写法和 stylelint 原生一样：

```ts
export default defineConfig({
  overrides: [
    {
      // 覆盖组件库样式的文件，要用高优先级的选择器压住组件库
      files: ['src/styles/vendor-overrides.scss'],
      rules: { 'no-descending-specificity': null },
    },
  ],
})
```

样式里按文件放宽的场景不多。常见的只有 CSS Modules（`*.module.css`）、覆盖第三方组件库样式的文件、reset / normalize 这类全局样式。按文件类型区分（`.scss`、`.vue`、HTML）本包已经处理了，不用自己写。

## 忽略一些文件 {#ignore}

```ts
export default defineConfig({ ignoreFiles: ['src/legacy/**', 'public/vendor/**'] })
```

也可以在项目根目录写 `.stylelintignore`，效果相同。

## 关掉减弱动态效果规则 {#reduced-motion}

项目已经在全局样式（如 `base.css`）里统一关掉了动画时，这条规则就没有意义了，直接关掉：

```ts
export default defineConfig({
  rules: { 'ruleo/media-prefers-reduced-motion': null },
})
```

存量项目第一次接入报错太多时，也可以先关掉，再逐步修。判断方法见 [减弱动态效果：全局重置](/reference/stylelint/reduced-motion#global-reset)。

## 加别的插件或预设 {#plugins}

本包已经带了 stylelint-scss 和 stylelint-order，它们没默认开启的规则可以直接打开，不用安装。

```ts
export default defineConfig({
  rules: {
    // SCSS 变量用小写开头
    'scss/dollar-variable-pattern': '^[a-z]',
  },
})
```

写在顶层的 `scss/` 规则对所有文件生效，`.css` 里没有 SCSS 语法，这类规则在 `.css` 上通常什么也查不到。只想让它作用于 SCSS 时，放进 `overrides`：

```ts
export default defineConfig({
  overrides: [
    {
      files: ['**/*.scss', '**/*.vue'],
      rules: { 'scss/dollar-variable-pattern': '^[a-z]' },
    },
  ],
})
```

本包没带的插件和预设，先安装，再写进 `plugins` / `extends`：

```ts
export default defineConfig({
  plugins: ['stylelint-某个插件'],
  rules: { '插件前缀/规则名': true },
})
```

插件和预设的名字由 stylelint 从项目目录解析，所以要装在有 `stylelint.config.ts` 的那个包里。

## 确认改动生效 {#check}

```sh
pnpm exec stylelint --print-config src/某个文件.scss
```

看输出里这条规则是不是你想要的设置。
