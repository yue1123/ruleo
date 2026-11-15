# 处理报错

## 在哪里运行 {#where}

| 在哪里          | 说明                                            |
| --------------- | ----------------------------------------------- |
| `pnpm depcheck` | 单独运行依赖检查                                |
| `pnpm verify`   | 和 typecheck、lint、test 一起运行，改完代码必跑 |
| CI              | 合并前的完整检查                                |

有两个地方**不会**运行依赖检查：

- **编辑器里没有实时提示**：dependency-cruiser 要读完整个项目才能判断，不像 ESLint 那样逐个文件检查
- **`git commit` 时不检查**：提交时的 Git hooks 只检查这次暂存的文件，依赖检查要看整个项目，留给 `pnpm verify` 和 CI

所以改完代码后，记得跑一次 `pnpm verify`。

## 读懂报错 {#read-output}

`pnpm depcheck` 的输出是这样的：

```
  warn no-unused-files: src/components/OldBanner.vue
    从入口 main.ts 出发引用不到这个文件，多半是没用的代码：确认没用就删掉。经 import.meta.glob 等方式加载的文件查不到引用，在
    .dependency-cruiser.ts 的 rules 里用 exclude.to 排除，如 { 'no-unused-files': {
    exclude: { to: ['^src/modules/'] } } }。

  error views-not-to-other-views: src/views/Home.vue → src/views/About.vue
    页面之间不能互相引用，页面只应出现在路由表里。按情况选一种改法：同一业务的页面放进同一个目录（如 views/order/List.vue 和
    views/order/Detail.vue）就可以互相引用；页面要当弹窗、抽屉复用时，把内容抽到
    components/，页面和弹窗都引用它；多个业务共用的部分抽到 components/、composables/ 或
    utils/。只引用类型（import type）不受限制。

  error components-not-to-api: src/components/UserCard.vue → src/api/user.ts
    components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用
    @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。


x 3 dependency violations (2 errors, 1 warnings). 11 modules, 10 dependencies cruised.
```

每条报错由三部分组成：

1. **级别和规则名**：`error components-not-to-api`
2. **哪个文件引用了哪个文件**：`src/components/UserCard.vue → src/api/user.ts`，箭头左边是要改的文件
3. **为什么不行、应该怎么改**：缩进的那几行

`no-unused-files` 这类关于单个文件的规则，只有文件名，没有箭头。

规则的详细说明和例子，按规则名到 [Vue 预设](./vue)、[React 预设](./react) 或 [通用规则](./common) 里查找。

### error 和 warning

只有 error 会让检查失败：退出码等于 error 的条数。warning 只是提醒，不影响 `pnpm verify` 和 CI 的结果。

目前只有 `no-unused-files` 是 warning，因为它偶尔会误报（见 [通用规则](./common#no-unused-files)）。看到它时，确认一下文件是不是真的没用了。

## 常见的几种报错 {#common}

| 规则                       | 通常的原因                           | 怎么改                                                   |
| -------------------------- | ------------------------------------ | -------------------------------------------------------- |
| `components-not-to-api`    | 组件里直接调用了请求函数             | 封装成 `composables/useXxx`，或放进 store 的 action      |
| `views-not-to-other-views` | 一个页面 import 了另一个页面         | 同业务放进同一目录，或把共用部分抽成组件                 |
| `composables-not-to-...`   | 逻辑里引用了组件或页面               | 返回数据和方法，由组件负责渲染                           |
| `http-client-only-in-api`  | 在 api 层以外直接用了 axios 等请求库 | 在 `api/` 里写请求函数，原来的地方调用它                 |
| `no-circular`              | 两个文件互相引用                     | 把共同依赖的部分抽到更低的层                             |
| `no-non-package-json`      | 用了没有声明的包                     | `pnpm add 包名`                                          |
| `not-to-unresolvable`      | 路径写错，或文件已被移动、删除       | 改正路径；虚拟模块见 [给规则加例外](./customize#exclude) |
| `not-to-dev-dep`           | 业务代码用了 devDependencies 里的包  | 挪到 `dependencies`，或只在测试里使用                    |
| `no-unused-files`（警告）  | 文件没有被任何地方用到               | 确认没用就删掉                                           |

表里是 Vue 预设的规则名，React 预设对应的是 `pages-not-to-other-pages`（页面之间）和 `hooks-not-to-...`（逻辑层引用 UI），其余同名。

分层规则的名字形如 `<from>-not-to-<to...>`，比如 `stores-not-to-views-router-components-composables` 表示 stores 不能引用这几层。

## 不能在代码里临时关掉 {#no-inline-disable}

dependency-cruiser 没有 `eslint-disable` 那样的注释，不能在某一行代码上关掉规则。所有调整都写在配置文件 `.dependency-cruiser.ts` 里，所以每个例外都是可见、可以 review 的。

这是有意的：越层的引用一旦能用一行注释绕过，分层很快就会被注释绕穿。规则真的不适用时：

- **存量代码一时改不完**：记成已知违规，只拦新增的，见 [定制规则：现有代码一时改不完](./customize#baseline)
- **个别文件确实是例外**：在配置里给规则加例外，见 [定制规则：给规则加例外](./customize#exclude)
- **整条规则不适合你的项目**：关闭它，见 [定制规则：关闭或改级别](./customize#rules)

配置文件也受 Git hooks 的 `risky-paths` 规则保护：AI agent 改了它，提交时会被拦下，等人确认。
