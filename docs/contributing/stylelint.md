# 维护 Stylelint 配置

这篇面向要修改 `@ruleo/stylelint-config` 本身的人。只是在项目里使用的话，不需要读这篇。

动手之前建议先读 [规则集的构成](/reference/stylelint/ruleset)。

## 在源码仓库里开发 {#dev}

本包在 ruleo 仓库的 `configs/stylelint-config/` 下开发。和其他共享包一样，在仓库里**不构建**，由 Node 原生的类型擦除直接运行，写代码时的语法限制见 [在仓库里开发：在仓库里不构建](/contributing/#no-build)。

常用命令（在仓库根目录执行）：

```sh
pnpm --filter @ruleo/stylelint-config test       # 跑本包的测试
pnpm --filter @ruleo/stylelint-config test -u    # 确认快照变化合理后更新快照
pnpm verify                                     # 改完必须跑：类型检查 + lint + 测试
```

## 目录结构 {#structure}

```mermaid
---
config:
  treeView:
    showIcons: true
    defaultIconPack: tabler
    extensionIcons:
      .ts: file-type-ts
      .txt: file-text
---
treeView-beta
configs/stylelint-config/
├── src/
│   ├── index.ts ## 入口 defineConfig：按顺序组合各组配置
│   ├── modules.ts ## 所有外部预设、插件都在这里解析成绝对路径
│   ├── globs.ts ## 默认忽略的文件
│   ├── configs/
│   │   ├── base.ts ## 官方预设，按文件类型
│   │   ├── tailwind.ts ## 放行 Tailwind 的 @ 规则和函数
│   │   ├── order.ts ## 属性顺序
│   │   └── project.ts ## 本项目的规则
│   └── rules/
│       └── media-prefers-reduced-motion.ts ## 自定义规则
└── test/
    ├── fixtures/ ## 各类文件的样例
    ├── __snapshots__/ ## 每类文件的规则快照
    └── …… ## 测试见下文
```

### 为什么预设要解析成绝对路径 {#modules}

stylelint 按配置文件所在的目录解析 `extends`、`plugins`、`customSyntax` 里写的包名。使用方用 pnpm 时，本包的依赖不会提升到项目根目录，写包名就找不到。所以 `src/modules.ts` 用 `import.meta.resolve` 从本包的位置把它们解析成绝对路径，其他文件只引用这些路径。新增预设或插件时在这里加一条；别处直接写包名，`define-config.test.ts` 会失败。

被继承的预设里再引用的包名（比如 recommended-scss 里的 `stylelint-scss`），stylelint 会从那个预设文件的位置解析，所以它们也要是本包的 `dependencies`。`stylelint-config-recommended-vue` 的 peer 依赖同理。

## 改规则 {#change-rule}

- **调整官方预设的规则**：写在 `src/configs/project.ts` 的 `rules` 里，不要改 `base.ts` 的继承关系。同时在 [规则集：对官方规则的调整](/reference/stylelint/ruleset#adjustments) 的表里加一行，写调整和原因（`documentation.test.ts` 会比较两边的规则名）
- **规则带自动修复时，先看修复会不会改变样式的行为**：提交时 Git hooks 带 `--fix` 运行并重新暂存，修复结果不经过人看。修复会改变兼容性或表现的（比如把写法换成要求更高浏览器版本的），给规则加 `disableFix: true`，只报错不修复，并在 `test/autofix.test.ts` 加一个用例，确认修复后代码不变。升级官方预设后新出现的可修复规则也要这样看一遍。已经接受的例外见 [架构决策：代价与约束](/design/decisions/stylelint#代价与约束)
- **Tailwind 的写法**：放行列表在 `src/configs/tailwind.ts`。它把几条核心规则写在顶层，又在 `.scss` / `.vue` 的 `overrides` 里重新关掉，因为 SCSS 预设本来就关着它们，写在顶层会被重新打开。改列表后在 `test/fixtures/tailwind.css`、`tailwind.scss` 里补对应的写法（列表里的 `@` 规则在 `tailwind.css` 里没有写法时，`expectations.test.ts` 会失败）
- **按文件类型调整**：在 `base.ts` 里加 `overrides`，再在 `test/helpers.ts` 的 `REPRESENTATIVE_FILES` 里加这类文件的代表路径，快照才会覆盖它（漏了 `snapshot.test.ts` 会失败）
- **改了之后**：运行测试，快照测试会失败并显示 diff，确认变化是你想要的，再 `test -u` 更新

新增关键的检查时，在 `test/fixtures/` 里加一个违规样例（见 [样例](#fixtures)）。

## 改减弱动态效果规则 {#reduced-motion}

规则在 `src/rules/media-prefers-reduced-motion.ts`，用例在 `test/media-prefers-reduced-motion.test.ts`，按「拦下 / 放行 / 自动修复」分组。

- 改行为时**先加用例**：规则里每个例外（跳过的 at-rule、算作关掉的写法）都要有一条放行用例，去掉例外时测试应当失败
- 报错文字写明「应该怎么改」，用户和 AI 都会照着报错改代码
- 只能用 stylelint 和 postcss 的公开 API。旧版规则深引用了 `stylelint/lib/utils/*`，升级随时会坏，这是重写的原因之一

## 升级官方预设或 stylelint {#upgrade}

官方预设升级时可能新增或调整规则，这正是直接继承的目的。升级后：

1. 运行测试，看规则快照的 diff，确认新增的检查合理
2. 新增的检查如果把 Tailwind 的写法报成错误（`tailwind` 样例会失败），在 `src/configs/tailwind.ts` 里放行
3. 查一下 `stylelint-config-recess-order` 是否已经支持新版 stylelint：支持的话，可以考虑把 `order.ts` 里抄来的分组换成直接依赖它

## 测试 {#tests}

测试在 `test/` 下，随 `pnpm verify` 运行，都是真实运行 stylelint：

| 文件                                   | 检查什么                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `expectations.test.ts` + `fixtures/`   | 每个 `expect: 规则名` 标记恰好报一次，且没有多余的报错；每类文件至少一个样例；Tailwind 放行的每个 `@` 规则都有写法 |
| `snapshot.test.ts` + `__snapshots__/`  | 每类文件实际生效的规则和选项；本包每个 `overrides` 的 `files` 都有代表文件                                         |
| `media-prefers-reduced-motion.test.ts` | 自定义规则的拦下、放行、自动修复                                                                                   |
| `autofix.test.ts`                      | 自动修复不改变样式的行为：不该修复的规则只报错，成对属性排序后保持先后                                             |
| `define-config.test.ts`                | `defineConfig` 的选项按 stylelint 原生的含义生效；预设、插件、语法都写成绝对路径                                   |
| `documentation.test.ts`                | 文档站「对官方规则的调整」表里的规则和 `project.ts` 一致                                                           |
| `package.test.ts`                      | 打包后装进临时项目，用 `.mjs` 和 `.ts` 配置真实跑一次（需要联网拿依赖元数据）                                      |

### 样例 {#fixtures}

样例放在 `test/fixtures/`，在违规的那一行**上面**写标记：

```css
.card {
  /* expect: property-no-unknown */
  colr: red;
}
```

一行报多条规则时用逗号分隔：`/* expect: 规则 A, 规则 B */`。没有标记的样例文件应当零报错。

## 发布 {#publish}

```sh
pnpm --filter @ruleo/stylelint-config publish
```

必须用 `pnpm publish`，`prepack` 会自动构建，原因见 [在仓库里开发：发布](/contributing/#publish)。运行时要用的包放 `dependencies`，`stylelint` 是 peer。
