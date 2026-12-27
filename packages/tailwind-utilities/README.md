# @ruleo/tailwind-utilities

Tailwind CSS v4 的项目通用工具类，React、Vue 项目通用。目前提供热区：`hit-x-*`、`hit-y-*`、`hit-*`。

本文只是速查。完整的文档在文档站的「Tailwind 工具类」，源文件在仓库的 [`docs/guide/tailwind.md`](https://github.com/yue1123/ruleo/blob/main/docs/guide/tailwind.md)，本地用 `pnpm docs:dev` 查看。为什么这么设计，见 [Tailwind 工具类决策](https://github.com/yue1123/ruleo/blob/main/docs/design/decisions/tailwind-utilities.md)。

## 使用

1. 安装（项目里已经按 Tailwind 官方文档接好了 v4）：

   ```sh
   pnpm add -D @ruleo/tailwind-utilities
   ```

2. 在引入 Tailwind 的 CSS 文件里，紧跟着 `@import "tailwindcss"` 引入本包：

   ```css
   @import 'tailwindcss';
   @import '@ruleo/tailwind-utilities';
   ```

## 热区

扩大元素的可点击范围，不改变布局。数值和 `px-*` / `py-*` 是同一套 spacing 刻度，也可以写任意长度。

| 类名           | 作用                                    |
| -------------- | --------------------------------------- |
| `hit-x-<n>`    | 左右各向外扩 `n` 个 spacing 单位        |
| `hit-y-<n>`    | 上下各向外扩                            |
| `hit-<n>`      | 四周各向外扩                            |
| `hit-x-[10px]` | 任意长度（`hit-y-[…]`、`hit-[…]` 同理） |
| `debug-hit`    | 把热区描出来，调试完删掉                |

```html
<button class="hit-x-3 hit-y-2">…</button>
```

- 不需要另外写 `relative`：工具类用 `:where()` 补上，优先级为 0，元素原本的 `absolute` / `fixed` / `sticky` 保留
- **不要在同一个元素上写 `static`**：热区会对齐到别的祖先，甚至盖住整个页面
- 热区用的是元素的 `::after`，不要在同一个元素上再用 `after:` 写别的内容
- 热区类名写错（`hit-x-1.3`）、热区和 `after:` 写在一起，在 `@ruleo/eslint-config` 里开 `tailwind: { entryPoint }` 后会报错，见文档站「接入 Tailwind 工具类」
- 元素会变成独立的层叠上下文（`isolation: isolate`），里面子元素的 `z-index` 不会越过元素和外面的元素比较
- **元素自己带 `overflow: hidden`（`truncate`、`line-clamp-*` 也是）时热区完全不生效**：整个被裁掉。截断的文字放进里面的元素，或者把热区加在外层
- 祖先元素有 `overflow: hidden` 时，超出祖先的部分会被裁掉
- 不要写 `hit-*!`：补上的 `position: relative` 会变成 `!important`，压过元素原本的定位
- CSS 变量要标明是长度（`hit-x-(length:--gap)`）；`hit-x-(--gap)`、`hit-x-px` 不生成任何 CSS，1px 写 `hit-x-[1px]`

## 开发

- 只有 CSS，不构建：`exports` 直接指向 `src/index.css`，发布的就是 `src/`
- 测试（`test/`）用真实的 Tailwind 编译器生成 CSS 并检查；`package.test.ts` 打包后用包名 `@import` 一次
- 升级 Tailwind 后快照变化是预期的：看过 diff 再 `pnpm --filter @ruleo/tailwind-utilities test -u`
