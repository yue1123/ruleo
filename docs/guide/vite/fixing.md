# 处理 Vite 报错

配置违反约定时，`pnpm dev`、`pnpm build` 或 `pnpm test` 一启动就失败，报错以 `ConventionsError:` 开头。照着它的第一行改就能解决。

## 读懂报错 {#read-output}

<figure class="gh-fig">
<div class="gh-term">
<div class="gh-part gh-part-1"><span>ConventionsError: resolve.alias 中的 @ 与 tsconfig 的 paths["@/*"] 重复：删掉 vite.config.ts 里的这条 alias，路径别名只在 tsconfig 里写</span><span>第一行：哪里不对，冒号后面是怎么改</span></div>
<div class="gh-part gh-part-3"><span>conventions() 已打开 resolve.tsconfigPaths，Vite 会直接读取 tsconfig 的 paths。</span><span>第二行起：为什么。有的报错没有这部分</span></div>
<div class="gh-part gh-part-2"><span>    at checkAliasConflicts (...)</span><span>调用栈：不用看</span></div>
</div>
<figcaption>别名写了两处时 <code>pnpm build</code> 的输出，省略了开头的 <code>error during build:</code> 和其余的调用栈</figcaption>
</figure>

## 所有报错 {#all}

按报错里的文字找对应的小节。

### 别名重复 {#alias}

```
ConventionsError: resolve.alias 中的 @ 与 tsconfig 的 paths["@/*"] 重复：删掉 vite.config.ts 里的这条 alias，路径别名只在 tsconfig 里写
```

`vite.config.ts` 的 `resolve.alias` 和 tsconfig 的 `paths` 写了同一个别名，或者 alias 落在 `paths` 的范围内（如 `@/components` 对 `@/*`）。

**怎么改**：删掉这条 alias。两边指向的位置不一样时，先确认哪个是对的，写进 tsconfig 的 `paths`。哪些写法算重复，见 [conventions() 选项：paths](/reference/vite/conventions#paths)。

### include 漏了 .vue {#vue-include}

```
ConventionsError: .vue 文件里的路径别名解析不到：在 tsconfig.json 的 include 里加上 "src/**/*.vue"
```

tsconfig 写的是 `"include": ["src"]` 这类不带扩展名的模式，它只匹配 TypeScript 文件，`.vue` 里的 `@/` 导入因此解析不到。类型检查不受影响，照常通过。

**怎么改**：照报错在 `include` 里加上 `.vue` 的模式：

```json
{
  "include": ["src", "src/**/*.vue"]
}
```

::: details 报错里的文件名、前面多出来的几行

- `paths` 写在 `references` 引用的文件里时，报错里的文件名是那个文件（如 `tsconfig.app.json`），改那个文件的 `include`
- `pnpm build` 时这条报错前面还有 Rolldown 加的 `Build failed with 1 error:` 和 `[plugin ruleo:paths]`，往下看一行就是它

原因的完整说明见 [conventions() 选项：Vue 项目的 include](/reference/vite/conventions#vue-include)。
:::

### 插件已由选项提供 {#duplicate-plugin}

```
ConventionsError: 插件 vite:legacy-config 已由 conventions({ legacy }) 提供：删掉 plugins 里手写的这个插件，选项写到 conventions({ legacy: { ... } })
```

`conventions({ legacy: true })` 已经加了 plugin-legacy，`plugins` 里又手写了一个 `legacy()`。`compression`、`analyze`、`fileRoutes`（手写的 `VueRouter()`）同理。

**怎么改**：删掉手写的插件，原来传给它的选项挪到 `conventions()` 里：

```ts
// 改之前
plugins: [conventions({ legacy: true }), legacy({ targets: ['chrome >= 64'] })]
// 改之后
plugins: [conventions({ legacy: { targets: ['chrome >= 64'] } })]
```

### 约定式路由缺少 vue-router {#file-routes-vue-router}

```
ConventionsError: conventions({ fileRoutes }) 需要 vue-router 5：运行 pnpm add vue-router@^5，或去掉 fileRoutes 选项
```

开了 `fileRoutes`，但项目里没装 vue-router，或者装的是 4.x（没有 `vue-router/vite` 这个入口）。约定式路由要用项目自己装的 vue-router 5，本包不自带。

**怎么改**：`pnpm add vue-router@^5`。项目不用约定式路由，就去掉 `fileRoutes`。

### 约定式路由有重名的路由 {#file-routes-duplicate-names}

```
ConventionsError: 约定式路由有重名的路由：在其中一个页面里用 definePage({ name: '...' }) 另起名字，或者改文件名
UsersId：src/pages/users-id.vue、src/pages/users/[id].vue
```

路由名按文件路径取大驼峰，两个不同的页面得到了同一个名字，第二行列出了是哪几个文件。vue-router 遇到同名路由时会让后加的替换先加的，其中一个页面就访问不到了。`pnpm build` 和 `pnpm dev` 启动时报这个错；dev 运行中出现时不退出，只在终端和浏览器控制台报。

**怎么改**：多数情况是文件名起得太像，改掉其中一个的文件名。确实要保留时，在其中一个页面里另起名字：

```vue
<script setup lang="ts">
definePage({ name: 'UserSettings' })
</script>
```

见 [路由名](/reference/vite/conventions#file-routes-names)。

### `conventions()` 加了两次 {#duplicate-conventions}

```
ConventionsError: conventions() 被添加了不止一次：plugins 里只保留一个 conventions()
```

通常是把共用的插件列表抽成了变量，又在 `plugins` 里写了一次。只保留一个。

### 选项写错 {#options}

```
failed to load config from <项目>/vite.config.ts
error during build:
ConventionsError: conventions() 没有选项 "lagecy"：可用的选项是 paths、env、metadata、i18nImages、chunkReload、testing、legacy、compression、analyze、fileRoutes
```

选项名拼错了。给只接受开关的 `paths`、`metadata`、`chunkReload`、`testing` 传了对象时是另一条：

```
ConventionsError: conventions({ paths }) 只接受 true / false
```

子选项也一样，写错名字或类型时报的是对应选项的名字：

```
ConventionsError: conventions({ env }) 没有选项 "dtsFile"：可用的选项是 dts
ConventionsError: conventions({ env: { dts } }) 要写成非空字符串（类型文件的位置），不生成时写 false
```

**怎么改**：照报错列出的名字改。每个选项能写什么，见 [conventions() 选项](/reference/vite/conventions)。

### 生成的文件过期了 {#generated-stale}

```
ConventionsError: 生成的文件 src/route-map.d.ts 不存在或者过期了：运行 pnpm build 重新生成，和这次改动一起提交
跑测试时只检查生成的文件，不改写它们
```

路由类型、环境变量的类型、多语言图片的 CSS 和 TS 都由 `pnpm dev` / `pnpm build` 生成，要提交。增删了页面、改了 `.env` 或图片，没有重新生成就跑测试时报这个错。

**怎么改**：运行 `pnpm build`，把变了的文件一起提交。

### 类型文件写不进去 {#environment-dts}

```
ConventionsError: 无法写入环境变量的类型文件 <项目>/blocked/environment.d.ts：检查路径和权限，或用 conventions({ env: { dts: '...' } }) 换个位置
Error: EEXIST: file already exists, mkdir '<项目>/blocked'
```

生成 `src/environment.d.ts` 时写入失败，第二行是系统给出的具体原因：这个例子里 `dts` 指向的目录 `blocked` 其实是一个已有的文件，另一个常见原因是没有写权限。

**怎么改**：按第二行的原因修复，或者用 `env.dts` 换个位置。

### 环境变量名不合法 {#environment-name}

```
ConventionsError: 环境变量名 VITE_A-B 不能写成 import.meta.env.VITE_A-B：改成只含字母、数字、下划线的名字，如 VITE_A_B
Vite 构建时会拒绝这种名字的 define，生成的类型声明也会有语法错误
```

`.env` 里带前缀的变量名含有 `-`、`.` 这类字符。代码里没法写成 `import.meta.env.X`，Vite 构建时也会报 `INVALID_DEFINE_CONFIG`。生成类型时发现的，报错里还会带上变量所在的文件，如 `VITE_A.B（.env.staging）`。

**怎么改**：按报错给的名字改，代码里引用它的地方一起改。

### 环境变量删光后，旧的类型文件还在 {#environment-stale}

```
ConventionsError: .env 文件里已经没有要生成类型的变量，删掉旧的生成文件 src/environment.d.ts；还要用的话把变量加回 .env
```

`.env` 文件里带前缀的变量都删掉了（或者 `.env` 文件都删了），但之前生成的类型文件还在。它声明的变量运行时已经是 `undefined`，类型检查却照样通过，所以报错而不是留着它。

**怎么改**：删掉报错里的文件。只把变量挪进了 `.env.local` 的，在 `.env.example` 里写一行示例值，类型就会重新生成。

### 多语言图片目录写错 {#i18n-images}

多语言图片的目录、文件名或默认语言不符合约定时报错。常见的三条：

```
默认语言 zh 没有图片目录（没写 defaultLang 时默认是 zh）：新建 src/assets/i18n/zh/，或用 conventions({ i18nImages: { defaultLang: 'en' } }) 改成已有的语言（en、ja）
默认语言 zh 缺少多语言图片 banner：在 src/assets/i18n/zh/ 下补上（其他语言缺图时会回退到默认语言，默认语言不能缺）
多语言图片 src/assets/i18n/zh/Top_Banner.png 要改名：文件名和子目录名只能用小写字母、数字和 -（名字会用作类名 bg-i18n-Top_Banner）
```

**怎么改**：照报错整理图片目录。`pnpm dev` 运行中增删图片出错时，dev 不会退出：报错显示在终端和浏览器的错误浮层上，改好后自动恢复。

::: details 不再使用多语言图片、删掉图片目录之后报错

删掉图片目录之后（写过 `defaultLang` 的也要去掉），旧的生成文件还引用着已删除的图片，会报：

```
src/assets/i18n 下已经没有多语言图片，删掉旧的生成文件 src/i18n-images.css、src/i18n-images.ts，并去掉 CSS 入口里对它的 @import；还要用的话把图片放回 src/assets/i18n/<语言>/
```

:::

::: details 其他会报错的情况

- 图片直接放在图片目录下，没有放进语言目录
- 语言目录名不是语言标签（`chinese` 要写成 `zh`）
- 两个语言目录只差大小写（`zh-TW` 和 `zh-tw`）
- 语言目录里放了不是图片的文件
- 两张图连上子目录后重名（`home/hero.png` 和 `home-hero.svg`）
- 写了 `defaultLang`，但图片目录不存在，或者里面一张图片都没有
- `dir` 指向的是一个文件
- 生成文件到图片的路径里有空白、引号、括号、`#`、`?`、`%`
- 生成文件和图片不在同一个盘（Windows）

约定见 [conventions() 选项：i18nImages](/reference/vite/conventions#i18n-images)。
:::

### 找不到测试的 setup 文件 {#setup-file}

```
⎯⎯⎯⎯⎯⎯⎯ Startup Error ⎯⎯⎯⎯⎯⎯⎯⎯
ConventionsError: 找不到测试的 setup 文件 ./src/test-setup.ts：新建这个文件，或在 vite.config.ts 里写 test.setupFiles 指向实际路径（不需要时写 []）
```

只在跑测试时出现：`conventions()` 默认加载的 `src/test-setup.ts`（`testing` 选项）被删掉或改了名。

**怎么改**：照报错给的办法选一种。不需要 setup 时不要留一个空文件，空文件过不了 lint。

## 下一步 {#next}

- 不报错，但结果和预期不一样：[Vite 常见问题](./faq)
- 这次报的是 lint、类型或提交时的错：[碰到报错怎么办](../workflow#errors)
