# 热区

扩大元素的可点击范围，不改变布局：图标按钮、关闭按钮、列表里的小开关，视觉尺寸小，但手指要点得到。

不需要另外写 `relative`：元素没有定位时工具类会补上；元素本来是 `absolute`、`fixed`、`sticky` 时保留原本的定位。

```html
<button class="hit-x-3 hit-y-2">
  <CloseIcon class="size-4" />
</button>
```

## 类名 {#classes}

| 类名        | 作用                         | 生成的扩展量                        |
| ----------- | ---------------------------- | ----------------------------------- |
| `hit-x-<n>` | 左右各向外扩                 | `--hit-x: calc(var(--spacing) * n)` |
| `hit-y-<n>` | 上下各向外扩                 | `--hit-y: calc(var(--spacing) * n)` |
| `hit-<n>`   | 四周各向外扩                 | 同时设置 `--hit-x` 和 `--hit-y`     |
| `debug-hit` | 给热区加红色虚线框和浅红底色 | 不改变热区范围                      |

- `<n>` 和 `px-*`、`py-*` 是同一套 spacing 刻度，要是 0.25 的倍数（`hit-x-1.5` 可以，`hit-x-1.3` 不生成任何 CSS）
- 任意长度写在方括号里：`hit-x-[10px]`、`hit-y-[0.5rem]`、`hit-[3px]`；不是长度的值（`hit-x-[red]`）不生成任何 CSS
- 用 CSS 变量时要标明是长度：`hit-x-(length:--gap)` 或 `hit-x-[length:var(--gap)]`。`hit-x-(--gap)`、`hit-x-[var(--gap)]` 不生成任何 CSS
- 没有 `hit-x-px`（`px-px` 那种 1px 的写法），写 `hit-x-[1px]`
- `hit-x-*` 和 `hit-y-*` 可以一起写，各管一个方向；不要再和 `hit-*` 一起写，两者设置同一个方向时谁生效取决于 Tailwind 生成规则的顺序
- 可以加 variant：`md:hit-y-2` 只在中等屏幕以上扩展
- 开了 [ESLint 检查](/guide/tailwind#lint) 时，写错的热区类名会直接提示怎么改（数值的写法同 `p-*`、`m-*`）

## 生成的 CSS {#output}

`hit-x-2` 经过 Tailwind 的 optimize（Lightning CSS，Vite / PostCSS 插件构建时也走这一步）后的输出，来自测试快照：

<!-- prettier-ignore -->
```css
.hit-x-2 {
  isolation: isolate;
}
:where(.hit-x-2) {
  position: relative;
}
.hit-x-2:after {
  --hit-x: calc(var(--spacing) * 2);
  inset: calc(var(--hit-y, 0px) * -1) calc(var(--hit-x, 0px) * -1);
  z-index: -1;
  content: "";
  position: absolute;
}
```

每一行都有原因：

| 写法                                      | 为什么                                                                                                                                                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 用 `::after` 铺一层透明的绝对定位层       | 伪元素上的点击归元素本身，不需要改 DOM，也不改变布局                                                                                                                                                                                       |
| 用 `::after` 而不是 `::before`            | iconfont 一类图标库普遍占用 `::before`                                                                                                                                                                                                     |
| 扩展量写在 `::after` 上，不写在元素上     | 自定义属性会继承：写在元素上时，元素里面的另一个热区会带上外层的扩展量                                                                                                                                                                     |
| 元素 `isolation: isolate` + `z-index: -1` | 热区在元素自己的子元素下面，元素里嵌套的按钮、链接仍然点得到；在元素外面的相邻元素上面。不这样做时，`::after` 会盖住元素的全部子元素                                                                                                       |
| `position: relative` 写在 `:where()` 里   | `::after` 要对齐元素本身，元素必须是定位元素。`:where()` 让这条声明的优先级为 0：元素上的 `absolute` / `fixed` / `sticky` 等类，以及不在 layer 里的样式（CSS Module、Vue 的 `<style scoped>`）写的 position 都会覆盖它，元素原本的定位保留 |

## 限制 {#limits}

- **不要把元素设为 `static`**（包括 `md:static` 这类带 variant 的写法）：元素不再是定位元素，`::after` 会对齐到最近的定位祖先，没有时对齐整个页面，把整页的点击都吞掉
- 写在 `@layer components` 里的 `position` 会被热区补上的 `relative` 覆盖：layer 的先后比优先级先比较。需要时把那条样式移出 layer，或在元素上写定位类
- 同一个元素上不要再用 `after:` 写别的内容，会和热区抢同一个伪元素；开了 [ESLint 检查](/guide/tailwind#lint) 时由 `ruleo/no-hit-area-after` 报错。把 `after:` 的样式移到内层或外层的元素上，或者改用 `before:`
- 元素变成独立的层叠上下文，里面子元素的 `z-index` 不会越过元素，见 [常见问题](/guide/tailwind#stacking)
- **元素自己带 `overflow: hidden` 时热区完全不生效**：`::after` 是元素的子元素，伸出去的部分全被元素自己裁掉。`truncate`、`line-clamp-*`、`overflow-hidden`、`overflow-auto` 都会这样。把热区加在外面包的一层上，或者把截断的文字放进里面的元素
- 祖先有 `overflow: hidden` 时，超出祖先的部分被裁掉
- **不要写 `hit-*!`**：important 会带到每一条声明上，补上的 `position: relative` 变成 `!important`，压过元素原本的 `absolute` / `fixed` / `sticky`。热区类名不需要 important
- 热区伸进后面的定位兄弟元素时，被兄弟元素盖住
- `<img>`、`<input>` 这类替换元素没有 `::after`，要在外面包一层再加热区
