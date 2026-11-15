# 接入项目

按下面四步接入。文档按 pnpm 项目编写，没有适配其他包管理器。

monorepo 里配置文件和脚本放在**每个有样式文件的包**里；单包项目都放在根目录。

## 1. 安装依赖 {#install}

```sh
pnpm add -D stylelint @ruleo/stylelint-config
```

- `stylelint`（18 及以上）是必需的 peer 依赖
- 官方预设、SCSS / HTML 解析器、属性顺序插件都是本包的 `dependencies`，不用自己装。用 pnpm 时这些包不会提升到项目根目录，本包内部用绝对路径引用它们，所以不装也能找到

## 2. 创建配置 {#config}

新建 `stylelint.config.ts`：

```ts
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig()
```

stylelint 可以直接加载 TypeScript 写的配置文件（需要 Node 22.18 及以上），不用装 `jiti`。Node 版本较低时写成 `stylelint.config.mjs`，内容相同。

和 ESLint 不同，这里不需要传 `tsconfigRootDir`，也没有 `react` / `vue` 开关：每类文件按扩展名自动套用对应的语法和规则。

## 3. 添加脚本 {#scripts}

```json
{
  "scripts": {
    "lint:style": "stylelint \"src/**/*.{css,scss,vue}\" --cache --cache-location node_modules/.cache/stylelint/ --cache-strategy content",
    "lint:style:fix": "stylelint \"src/**/*.{css,scss,vue}\" --fix --cache --cache-location node_modules/.cache/stylelint/ --cache-strategy content"
  }
}
```

- glob 要加引号，交给 stylelint 自己展开，不要让 shell 展开
- 只列项目里真有的扩展名。有 `.html` 等文件要检查时加上
- `--cache-strategy content`：按文件内容判断缓存是否有效，切分支不会让缓存白白失效

接入了 [Git hooks](/git-hooks/) 的项目，提交时会自动对暂存的样式文件运行 `stylelint --fix`，不用额外配置。

### 编辑器 {#editor}

VS Code 装 [Stylelint](https://marketplace.visualstudio.com/items?itemName=stylelint.vscode-stylelint) 扩展，在 `.vscode/settings.json` 里打开保存时修复，并让它检查 `.vue` 和 `.scss`：

```json
{
  "editor.codeActionsOnSave": { "source.fixAll.stylelint": "explicit" },
  "stylelint.validate": ["css", "scss", "vue", "html"]
}
```

扩展默认只检查 `.css` 和 PostCSS 文件，不写 `stylelint.validate` 的话 `.vue` 里的 `<style>` 不会有提示。

## 4. 确认生效 {#verify}

新建一个故意违规的文件 `src/demo.css`：

```css
.card {
  color: red;
  position: relative;
  colr: blue;
  transition: opacity 0.2s;
}
```

运行：

```sh
pnpm exec stylelint src/demo.css
```

应该报出三个问题，分别来自三类规则（属性顺序、官方 recommended、减弱动态效果）：

```
src/demo.css
  3:3  ✖  Expected "position" to come before "color"                                                                                                                                                                 order/properties-order
  4:3  ✖  Unknown property "colr"                                                                                                                                                                                    property-no-unknown
  5:3  ✖  ".card" 的 transition 在开启了「减弱动态效果」的系统里仍会播放：在 @media (prefers-reduced-motion: reduce) 里为同一选择器加上 transition: none，或把它写进 @media (prefers-reduced-motion: no-preference)  ruleo/media-prefers-reduced-motion

✖ 3 problems (3 errors, 0 warnings)
  2 errors potentially fixable with the "--fix" option.
```

再确认 `.vue` 也被检查了：在任意 `.vue` 的 `<style>` 里写一行 `word-break: break-word;`，应当报 `declaration-property-value-keyword-no-deprecated`（`break-word` 是已废弃的值）。确认完删掉这些改动。

## 下一步

- 把 [处理报错](./fixing) 发给团队里写样式的人（和 agent）
- 想调整规则：[定制规则](./customize)
- 项目已经在全局样式里统一关掉了动画：先读 [减弱动态效果：全局重置](./reduced-motion#global-reset)
