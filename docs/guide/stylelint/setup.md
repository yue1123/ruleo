# 接入 Stylelint

新建项目不用照这页做：用 `create-ruleo` [创建的项目](../getting-started) 已经配好了。这页给已有项目单独接入 Stylelint 用，一次接入全部工具见 [接入已有项目](../existing-project)。

## 1. 安装依赖 {#install}

```sh
pnpm add -D stylelint @ruleo/stylelint-config
```

- `stylelint` 是必需的 peer 依赖，版本范围是 `^18.0.0`，只支持 18.x。它要求 Node `^22.22.2 || ^24.15.0 || >=26.0.0`
- 官方预设、SCSS 和 Vue 的解析器、属性顺序插件都是共享包的依赖，不用自己装

## 2. 创建配置 {#config}

新建 `stylelint.config.ts`：

```ts
import { defineConfig } from '@ruleo/stylelint-config'

export default defineConfig()
```

不需要传 `tsconfigRootDir`，也没有 `react` / `vue` 开关：每类文件按扩展名自动套用对应的规则。stylelint 能直接加载 TypeScript 写的配置，不用装 `jiti`。

把 `stylelint.config.ts` 加进 `tsconfig.node.json` 的 `include`，选项名写错时 `pnpm typecheck` 才会报。

## 3. 添加脚本 {#scripts}

```json
{
  "scripts": {
    "lint:style": "stylelint \"src/**/*.{css,scss,vue}\""
  }
}
```

- glob 要加引号，交给 stylelint 自己展开
- 只列项目里真有的扩展名
- 自动修复不用另加脚本，写 `pnpm lint:style --fix`

::: details 文件很多时开启缓存
在脚本末尾加上 `--cache --cache-location node_modules/.cache/stylelint/ --cache-strategy content`，按文件内容判断缓存是否有效。
:::

接入了 [Git hooks](/guide/git-hooks/) 的项目，提交时会自动对暂存的样式文件运行 `stylelint --fix`，不用额外配置。VS Code 的扩展和设置见 [编辑器设置](../editor)。

::: details monorepo 里放在哪
配置文件和脚本放在每个有样式文件的包里。`stylelint` 还要在仓库根目录装一份：提交时的检查从根目录的 `node_modules/.bin` 调用它，根目录没装时这项检查会被跳过。
:::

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

运行 `pnpm exec stylelint src/demo.css`，应该报出三个问题，分别来自属性顺序、官方预设、减弱动态效果：

```
src/demo.css
  3:3  ✖  Expected "position" to come before "color"                                                                                                                                                                 order/properties-order
  4:3  ✖  Unknown property "colr"                                                                                                                                                                                    property-no-unknown
  5:3  ✖  ".card" 的 transition 在开启了「减弱动态效果」的系统里仍会播放：在 @media (prefers-reduced-motion: reduce) 里为同一选择器加上 transition: none，或把它写进 @media (prefers-reduced-motion: no-preference)  ruleo/media-prefers-reduced-motion

✖ 3 problems (3 errors, 0 warnings)
  2 errors potentially fixable with the "--fix" option.
```

再确认 `.vue` 也被检查了：在任意 `.vue` 的 `<style>` 里写一行 `word-break: break-word;`，应当报 `declaration-property-value-keyword-no-deprecated`。确认完删掉这些改动。

## 下一步 {#next}

- 第一次跑出一大批报错：先运行 `pnpm lint:style --fix`，属性顺序和减弱动态效果会自动修好。减弱动态效果报得太多时可以 [先关掉这条规则](./customize#reduced-motion)
- 报错怎么读、怎么改：[处理 Stylelint 报错](./fixing)
- 想调整规则：[定制 Stylelint 规则](./customize)

从旧版 `@nexus/config-stylelint` 迁移过来的项目，第一次跑会多报一些问题，原因见 [与旧版共享配置的差异](/reference/stylelint/ruleset#legacy)。
