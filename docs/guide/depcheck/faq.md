# 依赖检查常见问题

按症状查。报错怎么读、怎么改，见 [处理依赖检查报错](./fixing)。

## 检查结果不对 {#results}

### `.vue` 文件里的引用好像没被检查 {#vue-not-checked}

dependency-cruiser 需要 `@vue/compiler-sfc` 才能读懂 `.vue` 文件。找不到它时**不会报错**，只是把 `.vue` 当成没有任何引用的文件，违规都会漏掉。

运行 `pnpm exec depcruise --info`，确认 `@vue/compiler-sfc` 那一行开头是 ✔。不是的话，先确认项目装了 `vue`（`@vue/compiler-sfc` 是它的依赖）。

::: details 装了 vue 还是找不到
pnpm 默认会把依赖提升到 `node_modules/.pnpm/node_modules`，dependency-cruiser 能从那里找到。项目改过 pnpm 的 `hoist` 相关设置时可能找不到，这时把 `@vue/compiler-sfc` 装成项目的 devDependency。
:::

### `not-to-unresolvable` 报错，但项目能正常构建 {#unresolvable}

打包工具认识这个路径，而 dependency-cruiser 不认识。两种原因：

- **路径别名**：dependency-cruiser 不读 Vite 配置，别名要写在 tsconfig 的 `paths` 里，见 [满屏都是 `@/...` 解析不到](#alias)
- **构建插件提供的虚拟模块**：`virtual:*`、`~icons/*`、`vue-router/auto-routes` 已经放过了；其他的（比如 Nuxt 的 `#imports`）要 [加一个例外](./customize#exclude)

### `no-unused-files` 报了一个明明在用的文件 {#unused}

这条规则从入口 `src/main.ts`（React 是 `src/main.tsx`）出发，沿着 `import` 找。这些引用方式它看不到：

- `import.meta.glob('./modules/*.ts')` 批量加载
- 只在 `vite.config.ts`、`index.html` 或测试里用到
- 用模板字符串拼出来的动态路径：``import(`./locales/${lang}.ts`)``

确认是这几种情况后，把这些文件排除掉：

```ts
rules: { 'no-unused-files': { exclude: { to: ['^src/modules/'] } } }
```

这条规则只是警告，不处理也不会让检查失败。

### monorepo 里，引用其他 workspace 包的代码没被检查 {#workspace}

这是有意的：检查只覆盖当前包的 `src/`，引用到其他 workspace 包时不再往下走。在每个需要检查的包里各接入一次。

## 接入已有项目时 {#setup}

### 满屏都是 `@/...` 解析不到 {#alias}

```
  warn no-unused-files: src/views/Home.vue
  warn no-unused-files: src/components/UserCard.vue
  ...
  error not-to-unresolvable: src/views/Home.vue → @/components/UserCard.vue
  error not-to-unresolvable: src/router/index.ts → @/views/Home.vue
```

原因是配置读的 tsconfig 里没有 `paths`，别名都解析不到，还连带一大片 `no-unused-files`。

`create-ruleo` 生成的项目别名就在 `tsconfig.json` 里，不会碰到。create-vue 生成的项目别名写在 `tsconfig.app.json` 里，要加上 `tsConfig` 选项，见 [接入依赖检查](./setup#config)。

先解决这个问题再看别的报错：路径解析不到时，越层的引用也查不出来。

### 报错 `error TS18003: No inputs were found in config file` {#ts18003}

配置的那个 tsconfig 一个 TypeScript 文件都没匹配到：`include` 写错了，或者项目里只有 `.vue` 文件（TypeScript 不把 `.vue` 当成输入）。检查 `tsConfig` 指向的文件和它的 `include`。

## 其他 {#tool}

### 报错 `Your node version (…) is not supported` {#node}

dependency-cruiser 只支持 Node 22、24 和 26 以上，在 23、25 上直接报错退出，生成的项目也一样。换成 22（≥ 22.18）或 24。

### 为什么 `import type` 也算越层 {#import-type}

类型放在哪一层，就属于哪一层。`components/` 引用 `views/` 里定义的类型，说明组件依赖了页面的内部细节：页面一改，组件也得跟着改。被下面的层用到的类型，挪到 `types/`。

少数规则只看运行时的引用，比如循环依赖、页面之间互相引用，见 [检查的范围](/reference/depcheck/common#scope)。

### 支持 TypeScript 7 吗 {#ts7}

`create-ruleo` 生成的项目把 TypeScript 固定在 6.0，不受影响。

::: details 自己升级了 TypeScript 的项目怎么确认
看装的 dependency-cruiser 版本。运行 `pnpm exec depcruise --info`，`typescript` 那一行列出了支持的范围和实际检测到的版本。
:::
