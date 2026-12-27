# @ruleo/stylelint-config

共享的 stylelint 配置：官方 recommended 系列（CSS / SCSS / Vue / HTML 类文件）+ 放行 Tailwind 的写法 + 属性顺序 + 减弱动态效果检查。只管正确性和属性顺序，格式交给 Prettier。

本文只是速查。完整的文档在文档站的「样式检查」，源文件在仓库的 [`docs/guide/stylelint/`](https://github.com/yue1123/ruleo/blob/main/docs/guide/stylelint/index.md)，本地用 `pnpm docs:dev` 查看。为什么这么选，见 [样式检查决策](https://github.com/yue1123/ruleo/blob/main/docs/design/decisions/stylelint.md)。

## 使用

1. 安装（只需要 stylelint 和本包，预设和插件都是本包的依赖）：

   ```sh
   pnpm add -D stylelint @ruleo/stylelint-config
   ```

2. 在项目根目录新建 `stylelint.config.ts`（需要 Node 22.22.2+、24.15+ 或 26+）：

   ```ts
   import { defineConfig } from '@ruleo/stylelint-config'

   export default defineConfig()
   ```

3. 在 `package.json` 加脚本：

   ```json
   {
     "scripts": {
       "lint:style": "stylelint \"src/**/*.{css,scss,vue}\""
     }
   }
   ```

配合 `@ruleo/lefthook-config` 时，提交时会自动对暂存的样式文件运行 `stylelint --fix`。

## 包含什么

| 文件                          | 语法         | 规则                                                                  |
| ----------------------------- | ------------ | --------------------------------------------------------------------- |
| `.css`                        | 标准 CSS     | `stylelint-config-recommended`                                        |
| `.scss`                       | postcss-scss | `stylelint-config-recommended-scss`                                   |
| `.vue`                        | postcss-html | `stylelint-config-recommended-vue/scss`（放行 `:deep()`、`v-bind()`） |
| `.html`、`.astro`、`.svelte`… | postcss-html | `stylelint-config-recommended`                                        |

所有文件另外检查：

- `order/properties-order`：属性按「定位 → 显示 → 盒模型 → 文字 → 外观 → 动画」分组排列，可自动修复；作用于同一处的两种写法，物理属性 / 旧名在前、逻辑属性 / 标准名在后（`width` → `inline-size`），先写兼容写法再覆盖的写法修复后效果不变
- `ruleo/media-prefers-reduced-motion`：用了过渡或动画（`transition*` / `animation*`，简写和分开写的属性、`-webkit-` 前缀的写法都算，时长不超过 10ms 的不算，简写里第二个时间是延迟）的选择器，要在 `@media (prefers-reduced-motion: reduce)` 里关掉：设为 `none` 或把时长设为不超过 10ms，并且盖得过原声明（写在它后面；原声明带 `!important` 时也要带）；也可以把动画写进 `@media (prefers-reduced-motion: no-preference)`。级别是警告，可自动修复
  - 同一文件里有全局重置（reduce 里的 `*, *::before, *::after { transition-duration: 0.01ms !important; … }`）时，整个文件都算已关掉；重置必须带 `!important`，带 `!important` 的原声明不算在内
  - 规则只能看到当前文件：全局重置写在另一个文件（如 `base.css`）里时，所有元素都已覆盖，直接关闭这条规则：`rules: { 'ruleo/media-prefers-reduced-motion': null }`
  - 写在 reduce 媒体查询里的动画也会报错：那是在给要求减弱动态效果的用户加动画

对官方规则的调整：关闭 `font-family-no-missing-generic-family-keyword`；暂时关闭 `property-no-deprecated`、`declaration-property-value-keyword-no-deprecated`（替代写法超出兼容档的浏览器版本）；`selector-no-deprecated` 只报错不自动修复；关闭 `no-descending-specificity`；`no-duplicate-selectors` 在 `.scss` / `.vue` 也打开。

## 调整

所有自定义都写在 `defineConfig` 的一个选项对象里，字段名和含义与 stylelint 原生配置相同，按 stylelint 官方文档写即可：

| 字段          | 作用                                                                             |
| ------------- | -------------------------------------------------------------------------------- |
| `rules`       | 关闭或调整规则，覆盖内置设置；关闭写 `null`                                      |
| `ignoreFiles` | 追加忽略的文件（glob），加在内置的忽略列表后面                                   |
| `overrides`   | 按文件追加设置，排在内置配置之后                                                 |
| `extends`     | 追加的预设或配置文件，排在内置配置之后（同名规则以它为准，`rules` 仍然最后生效） |
| `plugins`     | 追加的插件                                                                       |

```ts
export default defineConfig({
  // 关闭或调整规则
  rules: { 'ruleo/media-prefers-reduced-motion': null },
  // 追加忽略的文件
  ignoreFiles: ['src/legacy/**'],
  // 按文件追加设置
  overrides: [{ files: ['**/*.module.css'], rules: { 'selector-class-pattern': null } }],
})
```

注意和 `@ruleo/eslint-config` 的写法不同：ESLint 的第一个参数只放开关（`tsconfigRootDir`、`react`、`ignores` 等），规则写在后面追加的 config 里；这里规则直接写在唯一的选项对象里，忽略文件的字段叫 `ignoreFiles` 而不是 `ignores`，关闭规则写 `null` 而不是 `'off'`。为什么不对齐，见 [样式检查决策](https://github.com/yue1123/ruleo/blob/main/docs/design/decisions/stylelint.md#为什么-defineconfig-的写法和-eslint-不一样)。

## 开发

- 外部模块在 `src/modules.ts` 里解析成绝对路径，新增预设或插件时在这里加一条
- 测试（`test/`）：自定义规则用例、`fixtures/` 样例（`expect: 规则名` 标记下一行）、每类文件的规则快照、打包后真实安装运行（需要联网）
- 改了规则或升级预设后快照变化是预期的：看过 diff 再 `pnpm --filter @ruleo/stylelint-config test -u`
