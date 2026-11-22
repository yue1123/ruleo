# 处理 Vite 报错

## 读懂报错 {#read-output}

违反约定时，`pnpm dev`、`pnpm build` 或 `pnpm test` 会直接失败，报错以 `ConventionsError:` 开头。比如别名在两处都写了，`pnpm build` 的输出是这样的（实际运行得到，省略了调用栈）：

```
error during build:
ConventionsError: resolve.alias 中的 @ 与 tsconfig 的 paths["@/*"] 重复：删掉 vite.config.ts 里的这条 alias，路径别名只在 tsconfig 里写
conventions() 已打开 resolve.tsconfigPaths，Vite 会直接读取 tsconfig 的 paths。
    at checkAliasConflicts (...)
```

- **第一行**：哪里不对，冒号后面是怎么改。照着第一行改就能解决
- **第二行起**（有的报错没有）：补充说明为什么
- **`at ...`**：调用栈，排查本包自身的问题时才需要看

编辑器的弹窗、CI 的日志摘要往往只显示第一行，所以每条报错的第一行都是一句完整的修改方法。

报错发生在编译代码之前：要么在加载 `vite.config.ts` 时（选项写错），要么在配置合并完之后（和约定冲突），要么在开发服务器、测试、构建刚启动时（[include 漏了 .vue](#vue-include)），所以不会看到和业务代码有关的错误混在一起。

## 所有报错 {#all}

下面每条都是实际运行得到的第一行。

### 别名重复 {#alias}

```
ConventionsError: resolve.alias 中的 @ 与 tsconfig 的 paths["@/*"] 重复：删掉 vite.config.ts 里的这条 alias，路径别名只在 tsconfig 里写
```

`vite.config.ts` 的 `resolve.alias` 和 tsconfig 的 `paths` 写了同一个别名，或者 alias 落在 `paths` 的范围内（如 `@/components` 对 `@/*`）。两处同时存在时，改一处另一处不会跟着变，类型检查和打包可能解析到不同的文件。

**怎么改**：删掉 `vite.config.ts` 里的这条 alias。如果它指向的位置和 `paths` 不一样，先确认哪个是对的，写进 tsconfig 的 `paths`。原因见 [约定详解：paths](/reference/vite/conventions#paths)。

### include 漏了 .vue {#vue-include}

```
ConventionsError: .vue 文件里的路径别名解析不到：在 tsconfig.json 的 include 里加上 "src/**/*.vue"
```

Vue 项目的 tsconfig 写的是 `"include": ["src"]` 这类不带扩展名的模式，只匹配 TypeScript 文件。Vite 只对 `include` 覆盖到的文件应用 `paths`，`.vue` 里的 `@/` 导入因此解析不到；vue-tsc 不受影响，类型检查照常通过。`paths` 写在 `references` 引用的文件里时，报错里的文件名是那个文件（如 `tsconfig.app.json`）。

`pnpm build` 时这条报错前面还有一行 Rolldown 加的 `Build failed with 1 error:` 和 `[plugin ruleo:paths]`，往下看一行就是它。

**怎么改**：照报错在 `include` 里加上 `.vue` 的模式，如 `"include": ["src", "src/**/*.vue"]`。原因见 [约定详解：Vue 项目的 include](/reference/vite/conventions#vue-include)。

### 插件已由选项提供 {#duplicate-plugin}

```
ConventionsError: 插件 vite:legacy-config 已由 conventions({ legacy }) 提供：删掉 plugins 里手写的这个插件，选项写到 conventions({ legacy: { ... } })
```

`conventions({ legacy: true })` 已经加了 plugin-legacy，`plugins` 里又手写了一个 `legacy()`。同一个插件跑两遍，产物会重复生成，甚至互相覆盖。`compression`、`analyze` 同理。

**怎么改**：删掉手写的插件，原来传给它的选项挪到 `conventions()` 里：

```ts
// 改之前
plugins: [conventions({ legacy: true }), legacy({ targets: ['chrome >= 64'] })]
// 改之后
plugins: [conventions({ legacy: { targets: ['chrome >= 64'] } })]
```

### `conventions()` 加了两次 {#duplicate-conventions}

```
ConventionsError: conventions() 被添加了不止一次：plugins 里只保留一个 conventions()
```

通常是把共用的插件列表抽成了变量，又在 `plugins` 里写了一次。只保留一个。

### 选项写错 {#options}

```
ConventionsError: conventions() 没有选项 "lagecy"：可用的选项是 paths、env、metadata、legacy、compression、analyze
```

```
ConventionsError: conventions({ paths }) 只接受 true / false
```

选项名拼错，或者给只接受开关的 `paths`、`metadata` 传了对象。这类报错在加载 `vite.config.ts` 时就会出现，输出里会先有一行 `failed to load config from .../vite.config.ts`。选项的写法见 [约定详解](/reference/vite/conventions)。

### 类型文件写不进去 {#environment-dts}

```
ConventionsError: 无法写入环境变量的类型文件 <项目>/blocked/environment.d.ts：检查路径和权限，或用 conventions({ env: { dts: '...' } }) 换个位置
Error: EEXIST: file already exists, mkdir '<项目>/blocked'
```

生成环境变量的类型文件时写入失败，第二行是系统给出的具体原因。上面这个例子里，`dts` 指向的目录 `blocked` 其实是一个已有的文件；其他常见原因是没有写权限。按原因修复，或用 `env.dts` 换个位置。

### 多语言图片目录写错 {#i18n-images}

`conventions({ i18nImages })` 扫描图片目录时，目录、文件名或默认语言不符合约定会报错，第一行写明怎么改，例如：

```
默认语言 zh 没有图片目录（没写 defaultLang 时默认是 zh）：新建 src/assets/i18n/zh/，或用 conventions({ i18nImages: { defaultLang: 'en' } }) 改成已有的语言（en、ja）
默认语言 zh 缺少多语言图片 banner：在 src/assets/i18n/zh/ 下补上（其他语言缺图时会回退到默认语言，默认语言不能缺）
多语言图片 src/assets/i18n/zh/Top_Banner.png 要改名：文件名和子目录名只能用小写字母、数字和 -（名字会用作类名 bg-i18n-Top_Banner）
```

`pnpm dev` 运行中增删图片出错时，dev 不会退出：同样的报错打印在终端、显示在浏览器的错误浮层上，按提示改好后自动恢复。

不再使用多语言图片、删掉图片目录（写过 `defaultLang` 的也去掉）后，旧的生成文件还引用着已删除的图片，会报：

```
src/assets/i18n 下已经没有多语言图片，删掉旧的生成文件 src/i18n-images.css、src/i18n-images.ts，并去掉 CSS 入口里对它的 @import；还要用的话把图片放回 src/assets/i18n/<语言>/
```

其他情况：`dir` 指向的是文件、生成文件到图片的路径里有空白 / 引号 / 括号 / `#` / `?` / `%`、生成文件和图片不在同一个盘（Windows）、语言目录里一张图片都没有（只有 `.gitkeep`）、两个语言目录只差大小写（`zh-TW` 和 `zh-tw`）、图片直接放在图片目录下（要放进语言目录）、语言目录名不是语言标签（`chinese` → `zh`）、放了不是图片的文件、两张图连接子目录后重名（`home/hero.png` 和 `home-hero.svg`）。约定见 [多语言图片](/reference/vite/conventions#i18n-images)。

### 找不到测试的 setup 文件 {#setup-file}

```
ConventionsError: 找不到测试的 setup 文件 ./src/test-setup.ts：新建这个文件，或在 vite.config.ts 里写 test.setupFiles 指向实际路径（不需要时写 []）
```

只在跑测试时出现，见 [测试配置](/reference/vite/testing#missing-setup)。

## 不是报错，但结果不对 {#unexpected}

有些情况不会报错，但结果可能和你想的不一样，常见的几种见 [常见问题](./faq)：环境变量的值变成了布尔值、类型文件没更新、`commit` 字段不见了等。
