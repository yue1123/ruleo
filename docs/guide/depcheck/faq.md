# 依赖检查常见问题

## 接入时 {#setup}

### 每次运行都打出一段 `MODULE_TYPELESS_PACKAGE_JSON` 警告

```
(node:72248) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///.../.dependency-cruiser.ts is not specified and it doesn't parse as CommonJS.
```

检查结果不受影响。原因是 `package.json` 里没有 `"type": "module"`，Node 要先试一遍 CommonJS 才发现配置文件是 ES 模块。加上 `"type": "module"`，或者把配置文件改名为 `.dependency-cruiser.mts`（脚本里的文件名跟着改）。

### 第一次运行，满屏都是 `@/...` 解析不到 {#alias}

```
  warn no-unused-files: src/views/Home.vue
  warn no-unused-files: src/components/UserCard.vue
  ...
  error not-to-unresolvable: src/views/Home.vue → @/components/UserCard.vue
  error not-to-unresolvable: src/router/index.ts → @/views/Home.vue
```

几乎每个用 `@/` 的引用都报 `not-to-unresolvable`，还连带一大片 `no-unused-files`。原因是配置读的 tsconfig 里没有 `paths`，别名都解析不到。

用 create-vue 生成的项目最容易碰到：根目录的 `tsconfig.json` 只有 `references`，别名写在 `tsconfig.app.json` 里。在配置里指定它：

```ts
export default defineConfig({ framework: 'vue', tsConfig: 'tsconfig.app.json' })
```

这时候其他规则的结果也不可信：路径都解析不到，越层的引用也就查不出来。先解决这个问题，再看别的报错。

### 报错 `error TS18003: No inputs were found in config file`

配置的那个 tsconfig 一个 TypeScript 文件都没匹配到，比如 `include` 写错了，或者项目里只有 `.vue` 文件、连 `main.ts` 都没有（TypeScript 不把 `.vue` 当成输入）。检查 `tsConfig` 指向的文件和它的 `include`。

### 加载配置文件失败

`.dependency-cruiser.ts` 由 Node 直接加载，需要 Node ≥ 22.18（更早的版本没有默认开启类型擦除）。用不了新版 Node 的话，把配置文件写成 `.dependency-cruiser.mjs`，内容不变，去掉类型即可。

## 检查结果不对 {#results}

### `.vue` 文件里的引用好像没被检查 {#vue-not-checked}

dependency-cruiser 需要 `@vue/compiler-sfc` 才能读懂 `.vue` 文件。找不到它时**不会报错**，只是把 `.vue` 当成没有任何引用的文件，所有违规都会被漏掉。

运行 `pnpm exec depcruise --info`，确认 `@vue/compiler-sfc` 那一行开头是 ✔。不是的话，确认项目装了 `vue`（`@vue/compiler-sfc` 是它的依赖）。pnpm 默认会把依赖提升到 `node_modules/.pnpm/node_modules`，dependency-cruiser 能从那里找到；如果项目改过 pnpm 的 `hoist` 相关设置，可能就找不到了，这时把 `@vue/compiler-sfc` 装成项目的 devDependency。

### `not-to-unresolvable` 报错，但项目能正常构建

能构建说明打包工具认识这个路径，而 dependency-cruiser 不认识。按顺序排查：

1. **路径别名**：`@/` 这类别名要写在配置的那个 tsconfig 的 `paths` 里，见 [上文](#alias)
2. **虚拟模块**：构建插件提供的模块在磁盘上不存在。`virtual:*`、`~icons/*`、`vue-router/auto-routes` 已经放过了；其他的（比如 Nuxt 的 `#imports`）加一个例外，见 [定制规则：给规则加例外](./customize#exclude)
3. **只在 vite.config 里配置的别名**：dependency-cruiser 不读 Vite 配置。把别名同时写进 tsconfig 的 `paths`，编辑器的跳转和类型检查也需要它

### `no-unused-files` 报了一个明明在用的文件

这条规则从入口（Vue 是 `src/main.ts`，React 是 `src/main.tsx`）出发，沿着 `import` 找。下面这些引用方式它看不到：

- `import.meta.glob('./modules/*.ts')` 批量加载
- 只在 `vite.config.ts`、`index.html` 或测试里用到
- 通过模板字符串拼出来的动态路径：``import(`./locales/${lang}.ts`)``

确认是这几种情况后，把这些文件排除掉：

```ts
rules: { 'no-unused-files': { exclude: { to: ['^src/modules/'] } } }
```

这条规则只是警告，不处理也不会让检查失败。

### 为什么 `import type` 也算越层

类型放在哪一层，说明它属于哪一层的概念。`components/` 引用 `views/` 里定义的类型，说明组件依赖了某个页面的内部细节：页面一改，组件也得跟着改。被下层用到的类型，应该挪到 `types/`。

只有两处对类型引用网开一面：

- **循环依赖**：只看运行时，环上有类型引用就不算环，因为编译后它就不存在了
- **页面之间**（`views-not-to-other-views`）：只引用另一个页面的类型可以

### monorepo 里，引用其他 workspace 包的代码没被检查

这是有意的：检查只覆盖当前包的 `src/`，引用到其他 workspace 包时不再往下走。每个包按自己的配置、自己的 package.json 检查，避免拿 A 包的依赖声明去判断 B 包的代码。在每个需要检查的包里都接入一次即可。

## 关于工具本身 {#tool}

### 编辑器里能实时看到吗

不能。dependency-cruiser 要读完整个项目才能判断依赖关系，没有编辑器插件。在 `pnpm verify` 和 CI 里会运行，见 [处理报错](./fixing#where)。

为什么不用能在编辑器里实时提示的 ESLint 规则来做分层，[架构决策：依赖检查](/design/decisions/depcheck) 里有完整的对比：功能、性能和复杂度都实测过。

### 能在某一行代码上临时关掉规则吗

不能，dependency-cruiser 没有这样的注释，所有调整都写在配置里，见 [处理报错：不能在代码里临时关掉](./fixing#no-inline-disable)。

### 支持 TypeScript 7 吗

暂不支持。当前的 dependency-cruiser 支持的 TypeScript 版本是 `<7`，`depcruise --info` 可以看到实际检测到的版本。
