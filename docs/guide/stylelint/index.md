# Stylelint

`@ruleo/stylelint-config` 是一套共享的样式检查规则。项目里写一行 `defineConfig()`，`.css`、`.scss`、`.vue` 的 `<style>` 和 HTML 里的 `<style>` 就都有检查了。

```ts
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig()
```

## 它检查什么

ESLint 只管脚本，样式写错了（拼错的属性名、不存在的属性值、已废弃的写法）不会有任何提示，要等到页面上看出来。这套规则管三件事：

- **写错了**：未知的属性和属性值、非法的选择器、重复的选择器、已废弃的属性等。直接继承 stylelint 官方的 recommended 系列，升级时跟着官方走
- **属性顺序**：属性按「定位 → 显示 → 盒模型 → 文字 → 外观 → 动画」分组排列，可以自动修复
- **减弱动态效果**：用了过渡或动画的地方，要照顾在系统里开启了「减弱动态效果」的用户，可以自动修复。这是本包自己写的规则，见 [减弱动态效果](/reference/stylelint/reduced-motion)

格式（缩进、空格、引号）不管，交给 Prettier。

不同的文件按各自的语法检查，不需要配置：

| 文件                                    | 语法                     | 规则                                |
| --------------------------------------- | ------------------------ | ----------------------------------- |
| `.css`                                  | 标准 CSS                 | stylelint 官方 recommended          |
| `.scss`                                 | SCSS                     | recommended-scss                    |
| `.vue`                                  | `<style>` 按 SCSS 解析   | recommended-scss，放行 `:deep()` 等 |
| `.html`、`.astro`、`.svelte`、`.php` 等 | 提取 `<style>`，标准 CSS | stylelint 官方 recommended          |

## 按你要做的事阅读

**在已接入的项目里写样式**：读 [处理报错](./fixing)。碰到减弱动态效果的报错，读 [减弱动态效果](/reference/stylelint/reduced-motion)。

**把它接入一个项目**：按 [接入项目](./setup) 的四步做完，再按需读 [定制规则](./customize)。想知道每类文件具体用了哪些规则，读 [规则集的构成](/reference/stylelint/ruleset)。

**修改这个包本身**：读 [维护本包](/contributing/stylelint)。

选型的来龙去脉（为什么直接继承官方预设、为什么写法和 ESLint 不一样）记录在 [架构决策：样式检查](/design/decisions/stylelint)。
