# Stylelint

`@ruleo/stylelint-config` 检查样式：`.css`、`.scss` 和 `.vue` 里的 `<style>`。五十来条规则都在包里，项目里只有一个三行的文件。

## 项目里的配置 {#config}

::: code-group

```ts [stylelint.config.ts]
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig()
```

:::

`create-ruleo` 生成的项目已经带上这个文件和 `lint:style` 脚本。已有的项目见 [接入 Stylelint](./setup)。

- `defineConfig()`：不传参数就是全部默认规则。没有框架开关，每类文件按扩展名自动套用对应的规则
- 依赖只有 `stylelint` 和 `@ruleo/stylelint-config` 两个。官方预设、SCSS 和 Vue 的解析器、属性顺序插件都跟着共享包装进来

## 它检查什么 {#what}

| 类别                 | 例子                                                                     | 能自动修复吗 |
| -------------------- | ------------------------------------------------------------------------ | ------------ |
| 写错了               | 拼错的属性名 `colr`、不存在的单位 `10pxx`、废弃的选择器 `:-webkit-any()` | 大多不能     |
| 属性顺序             | `position` 写在了 `color` 后面                                           | 能           |
| 减弱动态效果（警告） | 写了 `transition` 或 `animation`，没有为开启「减弱动态效果」的用户关掉   | 能           |

格式（缩进、空格、引号）不归它管，交给 Prettier。

减弱动态效果是新手最先碰到的：写一个 `transition` 就会报警告（不会让检查失败）。自动修复会在后面补一段媒体查询：

::: code-group

```css [你写的]
.card {
  transition: opacity 0.2s;
}
```

```css [自动修复之后]
.card {
  transition: opacity 0.2s;
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition: none;
  }
}
```

:::

::: info 为什么写个过渡也要管
有些用户看到大面积的动画会头晕，他们会在系统里打开「减弱动态效果」。页面不处理的话，动画照样播放。这件事写的时候想不到，测试时也看不出来，所以做成规则，并且能自动修复。详见 [减弱动态效果](/reference/stylelint/reduced-motion)。
:::

`.scss` 和 `.vue` 里查得比 `.css` 少一些：拼错的属性值（`display: flexx`）只在 `.css` 文件里能查出来。官方的 SCSS 预设关掉了这条规则，`.vue` 用的也是这套预设。

::: info 为什么直接用官方的规则
「写错了」这一类没有自己挑规则，直接继承 stylelint 官方的 recommended 预设。官方新增了检查，升级 `@ruleo/stylelint-config` 就能拿到；某条规则是什么意思，按规则名查 [stylelint 官方文档](https://stylelint.io/user-guide/rules) 就行。详见 [架构决策：样式检查](/design/decisions/stylelint)。
:::

## 一次检查的经过 {#how}

```mermaid
flowchart LR
  file([一个样式文件]) --> syntax[按扩展名<br/>选语法] --> rules[共享包的规则<br/>官方预设、属性顺序<br/>减弱动态效果] --> user[你在 defineConfig<br/>里写的设置] --> out([报错<br/>或自动修好])
  class syntax ghHit
```

`.css` 按标准 CSS 检查，`.scss` 按 SCSS 检查，`.vue` 取出 `<style>` 检查（`:deep()`、`v-bind()` 这些 Vue 的写法已放行）。这些都不用配置。你写的设置排在最后，所以能覆盖共享包的规则。

## 日常使用 {#daily}

```sh
pnpm lint:style         # 检查 src/ 下的 .css、.scss、.vue，不改文件
pnpm lint:style --fix   # 自动修复能修的，报出剩下的
```

编辑器保存时和 `git commit` 时也会自动修复，`pnpm verify` 里包含 `pnpm lint:style`，见 [日常开发流程](../workflow)。

## 下一步 {#next}

- 报错了：[处理 Stylelint 报错](./fixing)
- 想关掉或调整一条规则：[定制 Stylelint 规则](./customize)
- 用了 Tailwind、Less，或遇到奇怪的情况：[Stylelint 常见问题](./faq)
