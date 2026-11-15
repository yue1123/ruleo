# 处理报错

接入之后，stylelint 会在这几个地方运行。属性顺序和减弱动态效果能自动修复，剩下的按报错改样式。

| 在哪里                              | 做什么                           | 会改文件吗 |
| ----------------------------------- | -------------------------------- | ---------- |
| 编辑器（装了 Stylelint 扩展）       | 写样式时标出问题，保存时自动修复 | 会         |
| `pnpm lint:style:fix`               | 修复能自动修的问题，报出剩下的   | 会         |
| `git commit`（接入了 Git hooks 时） | 只检查暂存的文件，修复后重新暂存 | 会         |
| `pnpm lint:style`、CI               | 只检查，有问题就失败             | 不会       |

所以碰到报错时，先跑一次带 `--fix` 的命令，再看剩下什么。

## 读懂报错 {#read-output}

```
src/demo.css
  3:3  ✖  Expected "position" to come before "color"  order/properties-order
  4:3  ✖  Unknown property "colr"                     property-no-unknown
```

每行依次是 `行:列`、报错内容、规则名。规则名不带前缀的是 stylelint 自带的规则，`scss/` 来自 stylelint-scss，`order/` 来自属性顺序插件，`ruleo/` 是本包自己写的规则。

`.vue` 文件的行号是整个 `.vue` 文件里的行号，不是 `<style>` 块里的。

自带规则的说明在 [stylelint 规则列表](https://stylelint.io/user-guide/rules)，按规则名搜就能找到。

## 自动修复了什么 {#fix}

对上面 [接入项目](./setup#verify) 里的 `src/demo.css` 运行 `pnpm exec stylelint src/demo.css --fix`，文件变成：

```css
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
```

- 属性按分组重新排列。拼错的 `colr` 不在任何分组里，被排到了最后
- 后面补了一段 `@media (prefers-reduced-motion: reduce)`，为减弱动态效果的用户关掉过渡

拼错的属性名修不了，仍然会报 `property-no-unknown`，要手动改。

## 常见的几种报错 {#common}

| 规则                                                                         | 通常的原因                                                  | 怎么处理                                                  |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| `order/properties-order`                                                     | 属性顺序不对                                                | `--fix` 自动修复                                          |
| `ruleo/media-prefers-reduced-motion`                                          | 用了过渡或动画，没为减弱动态效果的用户关掉                  | `--fix` 自动补上；或者看 [减弱动态效果](./reduced-motion) |
| `property-no-unknown`                                                        | 属性名拼错，或用了浏览器私有属性                            | 改对属性名                                                |
| `declaration-property-value-no-unknown`                                      | 属性值不合法（拼错、单位错、这个属性不接受它）              | 改对属性值                                                |
| `declaration-property-value-keyword-no-deprecated`、`property-no-deprecated` | 用了已废弃的值或属性（如 `word-break: break-word`、`clip`） | 按报错换成新写法                                          |
| `no-descending-specificity`                                                  | 后面的选择器优先级更低，会被前面的覆盖                      | 调整选择器顺序，或提高后面选择器的优先级                  |
| `no-duplicate-selectors`                                                     | 同一个选择器写了两次                                        | 合并成一处                                                |
| `selector-pseudo-class-no-unknown`                                           | 伪类拼错                                                    | 改对。Vue 的 `:deep()`、`:global()`、`:slotted()` 已放行  |
| `scss/at-rule-no-unknown`                                                    | SCSS 里用了不认识的 `@` 规则（常见于 Tailwind）             | 见 [常见问题：Tailwind](./faq#tailwind)                   |

## 确实需要压掉一条规则 {#disable}

规则偶尔不适用于某一处。用注释关掉，写法和 ESLint 一样：点名规则，`--` 后面写原因：

```css
.a {
  /* stylelint-disable-next-line property-no-unknown -- 旧版浏览器的私有属性 */
  zoom-x: 1;
}
```

- **点名规则**：不点名的 `stylelint-disable` 会关掉所有规则
- **写明原因**：review 时才看得出是不是在绕过检查
- **SCSS 里也可以用 `//` 注释**：`// stylelint-disable-next-line 规则名 -- 原因`

本包默认不检查注释有没有写原因。想强制要求，在命令里加 `--report-descriptionless-disables`，没写原因的注释会报错：

```
  2:3  ✖  Disable for "property-no-unknown" is missing a description  --report-descriptionless-disables
```

如果觉得规则本身不合理，与其到处写注释，不如去改规则：见 [定制规则](./customize)。

## 查一个文件实际生效的规则 {#inspect}

不同类型的文件规则不同（比如 `.scss` 和 `.vue` 关掉了 `no-descending-specificity`），想确认某个文件实际生效的设置：

```sh
pnpm exec stylelint --print-config src/App.vue    # 输出这个文件生效的完整配置（JSON）
```

每类文件用了哪些规则，也可以直接看 [规则集的构成](./ruleset)。
