# 常见问题

和分工有关的行为（oxlint 失败时 ESLint 不运行、React 规则作用到没开 React 的包、多出 `oxc/*` 规则）集中在 [与 oxlint 分工](./oxlint#behaviors)。

## 接入时报错 {#setup}

### 报「从 xxx 向上没有找到 .oxlintrc.json」

ESLint 要读 oxlint 的配置，才知道哪些规则该关。在仓库根目录创建 `.oxlintrc.json`（见 [接入项目](./setup#oxlint)）；不用 oxlint 的话传 `oxlint: false`。

### 编辑器报 `No tsconfigRootDir was set` {#tsconfig-root-dir}

完整的报错是 `No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present`。原因是某个包的 `eslint.config.ts` 没传 `tsconfigRootDir`。

编辑器的 ESLint 扩展在同一个进程里加载多个包的配置，typescript-eslint 推断出多个候选目录，不知道用哪个。命令行每个包单独一个进程，所以复现不了。这也是 `tsconfigRootDir` 设为必填的原因：每个包都传 `import.meta.dirname`。

### 加载 `eslint.config.ts` 失败

ESLint 需要 `jiti` 才能加载 TypeScript 写的配置文件：`pnpm add -D jiti`。或者把配置文件改成 `eslint.config.mjs`。

### `.vue` 文件整个报解析错误

多半是 `<script>` 没写 `lang="ts"`，见 [规则集的构成：Vue 文件](./ruleset#vue)。

## 规则不按预期工作 {#rules}

### 在 eslint.config.ts 里改了规则，没生效

先确认这条规则是不是 oxlint 执行的（在 [全部规则](/rules/) 页看执行者）。是的话，要到 `.oxlintrc.json` 里改，见 [调整分工](./oxlint#adjust)。

不是的话，用 `pnpm exec eslint --print-config <文件>` 看这个文件上的实际设置：可能被后面的配置覆盖了，或者你写的 `files` 没匹配到这个文件。

### 压掉一条规则后，注释过期了却没有报错

压掉的是 oxlint 执行的规则时，过期的注释不会报出来，原因见 [压掉 oxlint 规则的注释](./oxlint#directives)。

## 编辑器里看到的和命令行不一样 {#editor}

- 确认 `.vscode/settings.json` 里有 `"eslint.workingDirectories": [{ "mode": "auto" }]`，否则 monorepo 里找不到各包的配置
- 改了 `eslint.config.ts` 或升级了依赖后，运行命令「ESLint: Restart ESLint Server」
- oxlint 的问题由 oxc 扩展显示，ESLint 扩展只显示 ESLint 的问题；两个扩展都要装
