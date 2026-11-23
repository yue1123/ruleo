# 定制 Stylelint 规则

默认规则不改也能用。需要调整时，往 `stylelint.config.ts` 的 `defineConfig()` 里传一个对象：

```ts
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig({
  rules: {
    // 关闭一条规则
    // eslint-disable-next-line unicorn/no-null -- Stylelint 用 null 关闭规则
    'order/properties-order': null,
    // 开启一条默认没开的规则
    'selector-class-pattern': ['^[a-z][a-z0-9-]*$', { message: '类名用小写字母和短横线' }],
  },
})
```

`null` 上面那行注释不能省：这个文件也要过 ESLint，而 ESLint 不允许写 `null`，不加的话 `pnpm lint` 会报 `unicorn/no-null`。

对象里可以写五个字段：`rules`、`overrides`、`ignoreFiles`、`extends`、`plugins`。名字和含义都与 stylelint 原生配置相同，按 [stylelint 官方文档](https://stylelint.io/user-guide/configure) 写即可。你写的设置排在共享包的规则之后，所以能覆盖它们。

::: info 为什么写法和 ESLint 不一样
`eslint.config.ts` 里第一个参数放开关，规则写在后面；这里只有一个对象。样式检查不需要 `tsconfigRootDir` 和框架开关，直接沿用 stylelint 原生的字段，官方文档照样适用。容易写错的有两处：忽略文件的字段叫 `ignoreFiles`，不叫 `ignores`；关闭规则写 `null`，不写 `'off'`。详见 [架构决策：样式检查](/design/decisions/stylelint#为什么-defineconfig-的写法和-eslint-不一样)。
:::

## 改一条规则 {#rules}

写法就是上面的例子。有两处容易踩到：

- **规则名没有补全**。写错时 `pnpm lint:style` 才报，并给出最接近的名字：`Unknown rule propety-no-unknown. Did you mean property-no-unknown?`
- **字段名写错**（比如写成 `ignores`）时编辑器和 `pnpm typecheck` 会报，stylelint 运行时不报

改完想确认是否生效，见 [查一个文件实际生效的规则](./fixing#inspect)。

## 只对一部分文件调整 {#overrides}

用 `overrides`，写法和 stylelint 原生一样：

```ts
export default defineConfig({
  overrides: [
    {
      // 图标字体没有通用字体族可写
      files: ['src/styles/iconfont.css'],
      // eslint-disable-next-line unicorn/no-null -- Stylelint 用 null 关闭规则
      rules: { 'font-family-no-missing-generic-family-keyword': null },
    },
  ],
})
```

按文件类型区分（`.css`、`.scss`、`.vue`）共享包已经处理了，不用自己写。

::: warning 只想改某一类文件时，不要写在顶层
顶层的 `rules` 对所有文件生效。`at-rule-no-unknown` 这类规则在 `.scss` 和 `.vue` 上本来是关着的，写在顶层会把它重新打开，SCSS 的 `@use`、`@mixin` 都会报错。只想改 `.css` 上的设置时，放进 `overrides` 并写 `files: ['**/*.css']`，例子见 [常见问题：Tailwind](./faq#tailwind)。
:::

## 忽略一些文件 {#ignore}

```ts
export default defineConfig({ ignoreFiles: ['src/legacy/**', 'public/vendor/**'] })
```

`dist`、`coverage`，以及脚本、JSON、Markdown、图片等非样式文件已经默认忽略。也可以在项目根目录写 `.stylelintignore`，效果相同。

## 关掉减弱动态效果规则 {#reduced-motion}

```ts
export default defineConfig({
  // eslint-disable-next-line unicorn/no-null -- Stylelint 用 null 关闭规则
  rules: { 'ruleo/media-prefers-reduced-motion': null },
})
```

两种情况可以关掉它：

- 项目已经在全局样式（如 `base.css`）里统一关掉了动画。stylelint 一次只看一个文件，看不到别的文件里的全局重置，其他文件里的报错都是多余的。全局重置的写法见 [减弱动态效果：全局重置](/reference/stylelint/reduced-motion#global-reset)
- 存量项目第一次接入，报错太多，先关掉再逐步修

## 开启更多规则 {#plugins}

共享包已经带了 stylelint-scss 和 stylelint-order，它们没默认开启的规则可以直接打开，不用安装：

```ts
export default defineConfig({
  overrides: [
    {
      files: ['**/*.scss', '**/*.vue'],
      // SCSS 变量用小写开头
      rules: { 'scss/dollar-variable-pattern': '^[a-z]' },
    },
  ],
})
```

::: details 加共享包没带的插件或预设
先安装，再写进 `plugins` / `extends`：

```ts
export default defineConfig({
  plugins: ['stylelint-某个插件'],
  rules: { '插件前缀/规则名': true },
})
```

插件和预设的名字由 stylelint 从项目目录解析，所以要装在有 `stylelint.config.ts` 的那个包里。
:::

## 通用的原则 {#principles}

嫌某条规则太严就调这一条，不要关掉整个工具；改动留在这个文件里，review 时看得见，见 [调整规则：三条原则](../customize#principles)。AI agent 的提交里改了 `stylelint.config.ts` 时，Git hooks 会拦下来 [等人确认](../customize#risky-paths)。
