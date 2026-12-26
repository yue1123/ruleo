# 处理 Stylelint 报错

碰到样式报错，先跑一次自动修复，再照着剩下的报错改：

```sh
pnpm lint:style --fix
```

编辑器保存、`git commit` 时做的是同样的修复，见 [日常开发流程](../workflow#matrix)。

## 读懂报错 {#read-output}

新建 `src/components/DemoCard/index.vue`，故意写错三处：

```vue
<template>
  <div class="card">demo</div>
</template>

<style scoped>
.card {
  color: red;
  position: relative;
  colr: blue;
  transition: opacity 0.2s;
}
</style>
```

<figure class="gh-fig">
<div class="gh-term">
<div class="gh-term-title">src/components/DemoCard/index.vue</div>
<div class="gh-part gh-part-1"><span>8:3  ✖  Expected "position" to come before "color"  order/properties-order</span><span>属性顺序，能自动修复</span></div>
<div class="gh-part gh-part-2"><span>9:3  ✖  Unknown property "colr"  property-no-unknown</span><span>写错了，要手动改</span></div>
<div class="gh-part gh-part-3"><span>10:3  ⚠  ".card" 的 transition 在开启了「减弱动态效果」的系统里仍会播放：在 @media (prefers-reduced-motion: reduce) 里为同一选择器加上 transition: none，或把它写进 @media (prefers-reduced-motion: no-preference)  ruleo/media-prefers-reduced-motion</span><span>减弱动态效果，是警告，能自动修复</span></div>
</div>
<figcaption><code>pnpm lint:style</code> 的输出，省略了对齐用的空格和末尾的汇总</figcaption>
</figure>

每行依次是 `行:列`、报错内容、规则名，行号是整个 `.vue` 文件里的行号。`✖` 是错误，`⚠` 是警告：只有警告时 `pnpm lint:style` 仍然通过。输出末尾的 `1 error and 1 warning potentially fixable with the "--fix" option.` 说明其中两条能自动修复。

规则名没有前缀的是 stylelint 自带的规则，在 [stylelint 规则列表](https://stylelint.io/user-guide/rules) 里按名字搜。`order/` 是 [属性顺序](/reference/stylelint/ruleset#order)，`ruleo/` 是共享包自己的规则，`scss/` 来自 stylelint-scss 插件。

## 自动修复了什么 {#fix}

运行 `pnpm lint:style --fix` 之后，`<style>` 变成：

```vue
<style scoped>
.card {
  position: relative;
  color: red;
  transition: opacity 0.2s;
  colr: blue;
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition: none;
  }
}
</style>
```

- 属性按分组重新排列。拼错的 `colr` 不在任何分组里，排到了最后
- 后面补了一段 `@media (prefers-reduced-motion: reduce)`，为开启「减弱动态效果」的用户关掉过渡
- 拼错的属性名修不了，仍然报 `property-no-unknown`，要手动改

不想要补上的那一段，可以把过渡写进 `@media (prefers-reduced-motion: no-preference)`，生成的项目的起始页 `src/pages/index.vue` 就是这样写的。两种写法见 [减弱动态效果](/reference/stylelint/reduced-motion#how)。

## 其他常见的报错 {#common}

上面例子里的三条之外，还常碰到这几条：

- `selector-no-deprecated`：用了已废弃的选择器（如 `:-webkit-any()`），按报错换成新写法。这条不自动修复：它的修复会换成 `:is()`，要求的浏览器版本更高，要自己确认目标浏览器支持
- `selector-pseudo-class-no-unknown`：伪类拼错，改对。Vue 的 `:deep()`、`:global()`、`:slotted()` 已放行
- `no-duplicate-selectors`：同一个选择器写了两次，合并成一处。嵌套展开后相同的也算（`.panel { .title {} }` 和 `.panel .title {}`）
- `scss/at-rule-no-unknown`：用了不认识的 `@` 规则，多半是拼错了。Tailwind 的 `@` 规则已放行，见 [常见问题：Tailwind](./faq#tailwind)

::: details 只在 `.css` 文件里出现的报错
`.scss` 和 `.vue` 用的是官方的 SCSS 预设，下面几条在那里是关掉的。

| 规则                                    | 通常的原因                                           | 怎么处理                                                     |
| --------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------ |
| `declaration-property-value-no-unknown` | 属性值不合法（拼错，或这个属性不接受它）             | 改对属性值                                                   |
| `at-rule-no-unknown`                    | 用了不认识的 `@` 规则：拼错，或在 `.css` 里写了 SCSS | 改对，或把文件改成 `.scss`，见 [常见问题](./faq#scss-in-css) |

:::

## 确实需要压掉一条规则 {#disable}

规则偶尔不适用于某一处。用注释关掉，点名规则，`--` 后面写原因：

```css
.a {
  /* stylelint-disable-next-line property-no-unknown -- 旧版浏览器的私有属性 */
  zoom-x: 1;
}
```

- 不点名的 `stylelint-disable` 会关掉所有规则
- 想强制要求写原因，在命令里加 `--report-descriptionless-disables`
- `.scss` 和 `<style lang="scss">` 里也可以用 `//` 注释

规则本身不合适时，不要到处写注释，去 [定制 Stylelint 规则](./customize)。

## 查一个文件实际生效的规则 {#inspect}

不同类型的文件规则不同，想确认某个文件实际生效的设置：

```sh
pnpm exec stylelint --print-config src/App.vue    # 输出这个文件生效的完整配置（JSON）
```

每类文件用了哪些预设，见 [规则集的构成](/reference/stylelint/ruleset)。
