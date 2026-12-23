# 减弱动态效果

`ruleo/media-prefers-reduced-motion` 是本包自己写的规则，默认开启，级别是警告（不会让检查失败）：**用了过渡或动画的地方，要为开启了「减弱动态效果」的用户关掉它。**

## 为什么要管 {#why}

macOS、iOS、Windows、Android 都有「减弱动态效果」的系统设置。前庭功能障碍的用户看到大面积的滑动、缩放、视差动画会头晕、恶心，他们会打开这个设置。浏览器通过媒体查询 `prefers-reduced-motion: reduce` 把这个设置告诉页面，但页面不处理的话，动画照样播放。

这件事很容易忘：写动画的时候没人会想到它，测试时也看不出来。所以做成规则，写了动画就提醒。背景见 [web.dev 的介绍](https://web.dev/articles/prefers-reduced-motion)。

## 什么样的写法会报错 {#what}

规则把动效分成两类：

| 类别 | 参与判断的属性                                      |
| ---- | --------------------------------------------------- |
| 过渡 | `transition`、`transition-duration`                 |
| 动画 | `animation`、`animation-name`、`animation-duration` |

带 `-webkit-` 前缀的写法（`-webkit-transition`、`-webkit-animation` 等）也算，和无前缀的属于同一类：现代浏览器里它们是同一个属性，reduce 里写哪一种都能关掉。

只要一条规则里写了会动起来的值，就要为减弱动态效果的用户关掉。值是 `none`，或者时长都不超过 10ms（如 `transition: color 0s`）的，本身就不会动，不报错。简写里每一项的第一个时间是时长、第二个是延迟：`transition: visibility 0s 1s` 是等 1 秒后瞬间切换，不算动画。

同一条规则里，同一类只报一次：写了 `animation-name` 又写了 `animation-duration`，只报第一个。

```
motion/nested.scss
  2:3  ⚠  ".card" 的 transition 在开启了「减弱动态效果」的系统里仍会播放：在 @media (prefers-reduced-motion: reduce) 里为同一选择器加上 transition: none，或把它写进 @media (prefers-reduced-motion: no-preference)  ruleo/media-prefers-reduced-motion
  5:5  ⚠  "&__icon" 的 animation 在开启了「减弱动态效果」的系统里仍会播放：在 @media (prefers-reduced-motion: reduce) 里为同一选择器加上 animation: none，或把它写进 @media (prefers-reduced-motion: no-preference)  ruleo/media-prefers-reduced-motion
```

## 三种改法 {#how}

### 在 reduce 里关掉（`--fix` 的做法） {#override}

在 `@media (prefers-reduced-motion: reduce)` 里写同一个选择器，把这类动效设为 `none`（或把时长设为不超过 10ms）：

```css
.card {
  transition: box-shadow 0.2s;
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition: none;
  }
}
```

`animation: none`、`animation-name: none`、`animation-duration: 0.01ms` 都能关掉动画；`transition: none`、`transition-duration: 0.01ms` 都能关掉过渡。

关掉的声明要按层叠规则真的盖得过原来的动画，选择器相同时看两点：

- **写在后面**：reduce 写在动画规则前面时，后写的动画照样生效，仍然报错。把 reduce 挪到后面，或者让 `--fix` 补
- **`!important`**：原声明带 `!important` 时，reduce 里关掉的声明也要带（`transition: none !important`），不带的压不过它。`--fix` 补的会照着带上。反过来，reduce 里带 `!important` 的不管写在前面还是后面都算

选择器先把嵌套展开成平铺写法再比较（展开方式和 Sass 一样）：嵌套在 `.card` 下的 `&__icon` 就是 `.card__icon`，`.a { &:hover {} }` 就是 `.a:hover`。所以 reduce 里写嵌套还是平铺都可以，组合符两边的空格、选择器里的注释也不影响。`--fix` 会把媒体查询直接嵌进原来的位置，下面是对上面 `nested.scss` 运行 `--fix` 的结果：

```scss
.card {
  transition: box-shadow 0.2s;

  &__icon {
    animation: spin 1s linear infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    &__icon {
      animation: none;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition: none;
  }
}
```

### 只在不需要减弱时播放 {#no-preference}

反过来，把动效整个写进 `no-preference` 里：默认不动，确认用户没有要求减弱才动。

```css
@media (prefers-reduced-motion: no-preference) {
  .card {
    transition: box-shadow 0.2s;
  }
}
```

`@media not (prefers-reduced-motion: reduce)` 和它等价，也可以。写在这里面的动效不检查。

### 全局重置 {#global-reset}

很多项目在全局样式里统一把所有元素的动效时长压到几乎为零：

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
```

reduce 里顶层的 `*`（可以带 `::before` 等伪元素）**带着 `!important`** 关掉了哪类动效，**同一个文件**里的这类动效就都不再报错。

`!important` 不能省：`*` 的优先级最低，不带 `!important` 的重置压不过任何类选择器，`.card { transition: … }` 照样会动，所以不带的不算全局重置。原声明自己带 `!important` 时，全局重置也压不过它（优先级更高的 `!important` 生效），要单独在 reduce 里关掉。

stylelint 一次只看一个文件，看不到别的文件里写了什么。全局重置写在另一个文件（如 `base.css`、`global.scss`）里时，所有元素其实都已经覆盖，这条规则就没有意义了，直接关掉它：

```ts
export default defineConfig({
  rules: { 'ruleo/media-prefers-reduced-motion': null },
})
```

## 在 reduce 里加了动画 {#inside-reduce}

写在 `prefers-reduced-motion: reduce` 里的动效会单独报错：这等于是给要求减弱动态效果的用户**加**动画，多半是把媒体查询写反了。

```css
@media (prefers-reduced-motion: reduce) {
  .toast {
    animation: fade-in 1s;
  }
}
```

```
motion/inside.css
  3:5  ⚠  ".toast" 的 animation 写在 @media (prefers-reduced-motion: reduce) 里，是在给要求减弱动态效果的用户加动画：这里应当设为 none，动画移到 @media (prefers-reduced-motion: no-preference) 里  ruleo/media-prefers-reduced-motion

⚠ 1 problem (0 errors, 1 warning)
  1 warning potentially fixable with the "--fix" option.
```

和这条规则的其他报错一样是警告，不会让检查失败。它**不会自动修复**，要手动把媒体查询改成 `no-preference`。末尾的「potentially fixable」是 stylelint 按规则统计的：这条规则的其他报错能修，它就把这条规则的报错都算作可修复。

## 不检查的地方 {#skipped}

- `@keyframes` 里的声明：它们是动画的内容，不对应具体元素
- SCSS 的 `@mixin`、`@function` 里的声明：要看被 `@include` 到哪里才知道作用于谁。`@include` 的内容块（`@include hover { … }`）会作用于外层选择器，**要**检查
- 选择器（包括外层的父选择器）里有插值（`.btn-#{$size}`）或是 SCSS 占位符（`%fade`）：展开不了，没法比较

## 局限 {#limits}

- 只看当前文件，见上面的 [全局重置](#global-reset)
- 选择器展开后要一致才算：`.a .b` 和 `.b` 不同；`:is(.a, .b)` 不会拆成 `.a`、`.b` 两项，`.x:is(.a)` 也不会被当成 `.x.a`。写 reduce 覆盖时照抄原规则的选择器最稳
- 选择器列表要每一项都关掉：`.a, .b` 只在 reduce 里关掉了 `.a` 时，仍然报错
- 只比较同一选择器的声明，不计算优先级：reduce 里用更具体的选择器（如 `body .a`）关掉 `.a` 的动画，实际能生效，规则仍然报错。照抄原规则的选择器即可
