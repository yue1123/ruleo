# 维护模板仓库

模板放在一个独立的 git 仓库里（下面叫「模板仓库」），`create-ruleo` 运行时拉取它。这一页写给改模板的人。

## 新建自己的模板仓库 {#init}

想用自己的模板和生成器，不用从空目录写起：

```
$ ruleo templates init my-templates
✓ templates init（templates）

  已新建模板仓库 my-templates，35 个文件
  项目模板  vue-app、react-app
  生成器    page、component、hook

  怎么改、怎么加模板和生成器，写在它的 README.md 里。先试一下：
    ruleo generate list --source ./my-templates
    ruleo create my-app --template vue-app --source ./my-templates
```

建出来的仓库能直接用：两个项目模板（`vue-app`、`react-app`）和三个生成器（`page`、`component`、`hook`）。项目模板预装了 Vitest，生成器新建的代码都带测试，用 `pnpm test` 跑。它们只用 npm 官方源上的依赖，不要求装 `@ruleo/*` 的共享配置。按自己的约定改掉里面的文件，推到团队的 git 服务器，之后：

```sh
ruleo create my-app --template vue-app --source <你的模板仓库地址>
cd my-app
ruleo generate new page users --set title=用户      # 新建 src/pages/users/index.vue，打开 /users 就是它
ruleo generate new component UserCard               # 新建 src/components/UserCard/，根组件是里面的 index
ruleo generate new hook useUsers                    # Vue 写到 src/composables/，React 写到 src/hooks/
```

在已有的项目里用这些生成器，要先装上测试工具，不然生成的测试会让类型检查报错：Vue 装 `vitest jsdom @vue/test-utils`，React 装 `vitest jsdom @testing-library/react @testing-library/dom`，再在 `vite.config.ts` 里加 `test: { environment: 'jsdom', globals: true }`。完整的步骤写在仓库的 `README.md` 里。

只要项目模板就删掉 `generators.json` 和 `generators/`，只要生成器就删掉 `templates.json`、`layers/` 和 `templates/`。目录怎么放、怎么加模板和生成器，写在仓库的 `README.md` 里，下面几节讲得更细。生成器的完整写法见 [参考：generators.json](/cli/reference#generators-json)。

## 仓库结构 {#structure}

```
templates.json        清单：格式版本 + 每个模板用到的层
layers/<层>/          几个模板共用的文件
templates/<模板>/     这个模板独有的文件
generators.json       清单：有哪些生成器（可以没有）
generators/<生成器>/  生成器的模板文件
README.md 等          模板仓库自己的文件，不会进入生成的项目
```

ruleo 自己的模板仓库里，`templates.json` 现在是这样：

```json
{
  "schemaVersion": 1,
  "templates": {
    "vue-app": {
      "description": "Vue 应用（Vite + Vue Router + Pinia + TanStack Query + vue-i18n）",
      "layers": [
        "base",
        "turbo",
        "eslint",
        "stylelint",
        "tailwind",
        "depcheck",
        "knip",
        "i18n",
        "vitest",
        "msw",
        "http",
        "e2e"
      ],
      "starters": [
        "index.html",
        ".env",
        ".env.development",
        "src/main.ts",
        "src/App.vue",
        "src/style.css",
        "src/pages",
        "src/router",
        "src/route-map.d.ts",
        "src/api/http.ts",
        "src/api/greeting.ts",
        "src/composables/useGreeting.ts",
        "src/types/greeting.ts",
        "src/mocks/handlers.ts",
        "src/locales/lang"
      ]
    }
  }
}
```

每个字段的含义见 [创建项目的参考：templates.json](/reference/create#manifest)。`schemaVersion` 只在清单的结构变了、旧版 ruleo 读不懂时才加一，新增模板、改层的内容都不用改它。

## 生成项目时怎么组合 {#compose}

CLI 按 `layers` 的顺序依次叠加 `layers/<层>/` 下的文件，最后叠加 `templates/<模板>/`：

```mermaid
flowchart TB
  subgraph layers["layers/：按 layers 的顺序叠加"]
    direction LR
    base --> eslint --> stylelint --> tailwind --> depcheck --> knip --> vitest --> msw --> http --> e2e
  end
  layers --> tpl["templates/vue-app"] --> out[生成的项目]
  class tpl ghHit
```

叠加时只有两条规则。

**1. `package.json` 深合并。** 每个层可以有自己的 `package.json`，只写这个层需要的脚本和依赖。同一个键在两个地方写了不同的值时报错：

```
package.json 的 devDependencies.typescript 在层 base 和层 vitest 里写了不同的值，只在其中一处写它。
```

**2. 其他文件只能出现在一处。** 两个地方有同名文件时报错：

```
.gitignore 同时出现在层 base 和模板 vue-app 里，只能放在其中一处（只有 package.json 会合并）。
```

两种情况都直接报错，不让后面的覆盖前面的：静默覆盖的话，你改了一个层，却可能发现某个模板根本没用上你的改动。

生成之后，根目录 `package.json` 的 `name` 会改成项目名，依赖按字母排序，并把 [模板来源](/reference/create#provenance) 写进 `ruleo.config.ts`：模板没带这个文件就新建，带了就加在最前面。除此之外 CLI 不改写任何内容。

::: info 为什么用层，不用带条件语法的模板文件
层里的每个文件都是普通文件，能直接 lint、做类型检查。EJS 那样的条件模板本身不是合法代码，写错了要生成项目后才发现。详见 [架构决策：创建项目](/design/decisions/create)。
:::

::: details 几条边角规则

- 合并 `package.json` 时，对象逐个键合并，数组合并去重
- 子目录里的 `package.json`（比如 `http` 层的 `packages/http/package.json`）按路径分别合并
- `.DS_Store`、`Thumbs.db`、`node_modules`、`.git` 不会被复制
- 模板里不能有符号链接，遇到时报错，要换成普通文件
- 只差大小写的路径（`README.md` 和 `readme.md`，目录名也算）分在两处时报错：macOS、Windows 默认不区分大小写，写入时会互相覆盖
- 同一个路径在一处是文件、在另一处是目录（`foo` 和 `foo/x`）时报错，不等到写入时才失败

:::

## 文件放在层里还是模板里 {#layer-or-template}

- **放在层里**：和框架无关、几个模板都一样的文件，以及某个工具的依赖和脚本
- **放在模板里**：按框架不同的配置（`eslint.config.ts`、`.dependency-cruiser.ts`、`vite.config.ts`、`tsconfig.json`）和业务代码（`src/`、`index.html`）

好几个模板都要、但内容各不相同的文件（比如 `.vscode/extensions.json`，Vue 模板推荐 Vue 扩展），由各模板自己提供。能写成通用的就放进层：`.vscode/settings.json` 把 Vue、React 的文件类型都列上，放在 `base` 层，所有模板共用一份。

::: details 现有的十一个层各带什么

| 层          | 内容                                                                                                                                                                                                                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base`      | TypeScript、ruleo（`@ruleo/cli`）的依赖；Prettier、lefthook 的依赖和配置，以及 `secrets` 规则扫描密钥用的 secretlint；`.gitignore`；`prepare` / `format` 脚本；`pnpm-workspace.yaml`（`packages/*` 和依赖的供应链防护）；`.vscode/settings.json`（保存时修复、格式化，文件树里折叠配置文件） |
| `eslint`    | oxlint + ESLint 的依赖和 `lint` / `lint:fix` 脚本、`.oxlintrc.json`                                                                                                                                                                                                                          |
| `stylelint` | Stylelint 的依赖和 `lint:style` 脚本、`stylelint.config.ts`                                                                                                                                                                                                                                  |
| `tailwind`  | Tailwind CSS v4 和它的 Vite 插件、`@ruleo/tailwind-utilities`，`src/style.css`（入口和颜色）。用它的模板要在 `vite.config.ts` 加 `tailwindcss()`、在 `eslint.config.ts` 写 `tailwind`、在 `main.ts` 引入样式                                                                                 |
| `depcheck`  | dependency-cruiser 的依赖和 `depcheck` 脚本                                                                                                                                                                                                                                                  |
| `knip`      | Knip 的依赖和 `knip` 脚本、`knip.config.ts`；`verify` 里跑 `pnpm knip` 写在模板的 `package.json` 里                                                                                                                                                                                          |
| `i18n`      | x18n（`@x18n/cli`）的依赖和 `i18n` 脚本（`x18n check`）；`verify` 里跑 `pnpm i18n` 写在模板的 `package.json` 里。i18n 库、`x18n.config.json`（用哪个预设、语言文件在哪）和语言文件按框架写在模板里                                                                                           |
| `vitest`    | Vitest、jsdom、jest-dom 的依赖，`test`、`test:repeat` 脚本；`src/test-setup.ts` 由各模板自己写                                                                                                                                                                                               |
| `msw`       | MSW 的依赖、`src/mocks/`（开发用的 worker、测试用的 server；`handlers.ts` 由各模板自己写）、`.env` 的 `VITE_ENABLE_MOCK` 和它生成的 `src/environment.d.ts`                                                                                                                                   |
| `http`      | 请求层：本地包 `packages/http`（`@local/http`，基于 ky，带测试）、应用对它的依赖、`src/api/http.ts`（本项目的请求实例）。用它的模板要在 `.dependency-cruiser.ts` 写 `httpPackage`、在入口接上 QueryClient，见 [架构决策：请求层](/design/decisions/http-layer)                               |
| `e2e`       | 用真实浏览器跑的测试：Playwright 的依赖、`test:e2e` 脚本、`playwright.config.ts`、`e2e/smoke.test.ts`；`verify` 里跑 `pnpm test:e2e` 写在模板的 `package.json` 里。页面地址从 `src/route-map.d.ts` 读，用它的模板要开约定式路由，见 [架构决策：真实浏览器冒烟测试](/design/decisions/e2e)    |

:::

## 新增模板 {#add-template}

1. 新建 `templates/<模板>/`，放这个模板独有的文件
2. 在 `templates.json` 里加一项，写上 `description` 和用到的 `layers`
3. 照下面的 [改完怎么验证](#verify) 跑一遍

有起始页这类代码时，再写上 `starters`：列出生成以后归项目的文件和目录，如 `["src/main.ts", "src/pages"]`。项目改过它们以后，`upgrade-template` 就不再动，不会和业务代码冲突。**以后还要靠升级修的不要写进去**，比如请求层的公共代码、测试的准备文件。规则见 [参考：起始代码](/reference/create#starters)。

新增层同理：新建 `layers/<层>/`，再写进用到它的模板的 `layers`。模板名和层名只能用小写字母、数字和 `-`。

按项目类型决定需要哪些层（[现有的层](#layer-or-template)），比如工具库没有样式，就不加 `stylelint` 层。不要为了让使用者可以选，拆出带和不带某个工具的两个模板，原因见 [调一条规则，不要关掉整个工具](../customize#no-switches)。

## 改完怎么验证 {#verify}

### 1. 用本地的模板仓库生成一个项目 {#local}

```sh
node <ruleo 路径>/packages/cli/src/bin.ts create my-app --template vue-app --source ../ruleo-templates
```

`--source` 指向本地目录、并且不写 `--ref` 时，CLI 直接读工作区的文件，改了不用先提交；被 `.gitignore` 忽略的文件（`.env.local`、`dist/` 等）不会被复制。加上 `--ref my-branch` 则按 git 提交拉取，适合确认提交后的结果。

`@ruleo/cli` 还没有发布，所以这里直接运行 ruleo 仓库里 ruleo 的源码（`pnpm create @ruleo` 运行的也是它）。给生成的项目装依赖的办法见 [共享包发布之前怎么试用](./#before-publish)。

### 2. 在生成的项目里跑通检查 {#checklist}

1. `pnpm install` 成功，Git hooks 装上了（`.git/hooks/pre-commit` 存在）
2. `pnpm verify` 全部通过：模板自带的代码必须能直接过全部检查
3. `pnpm build` 成功
4. `pnpm dev` 打开页面，浏览器控制台没有报错

### 3. 同步说明和文档 {#docs}

改了代码的写法（请求、文案、测试、目录），同步模板 `docs/` 里对应的一篇，和生成器。`AGENTS.md` 每次对话都整份加载，只放命令、必须遵守的规则和索引，具体写法放进 `docs/`。

改了模板里的配置文件，要同步更新文档站的 [认识生成的项目](../project) 和对应工具的概览页：它们原样展示模板里的文件。

## 容易踩的坑 {#pitfalls}

- **Vue 模板的 tsconfig 要显式包含 `.vue`。** `"include": ["src"]` 匹配不到 `.vue` 文件，启动、测试、构建时都会报错，要加上 `"src/**/*.vue"`，见 [处理 Vite 报错](../vite/fixing#vue-include)
- **`tsconfig.json` 只做入口。** 配置文件和 `e2e/` 归 `tsconfig.node.json`，新加的配置文件要写进它的 `include`，否则编辑器里会报找不到 `process`、`node:fs`
- **应用内的导入不要带 `.ts` 后缀。** 应用的 tsconfig 没有开 `allowImportingTsExtensions`，写 `@/router/index.ts` 会让类型检查失败，写成 `@/router`
- **用 `vitest` 层的模板要自己写 `src/test-setup.ts`。** `conventions()` 默认加载这个文件（`testing` 选项），文件不存在时测试直接报错。它放在模板里而不是 `vitest` 层：用了 `msw` 层的模板要在里面启动 mock server，没用的不需要
- **模板里至少要有一个测试文件。** 没有测试时 `vitest run` 会失败，`pnpm verify` 跟着失败

## 依赖版本 {#versions}

依赖版本写在各层和各模板的 `package.json` 里，CLI 不会改写。升级依赖就是改这里的版本号，合并后新建的项目用上新版本；已经生成的项目不受影响，由项目自己升级。

同一个依赖只在一个地方写版本，比如 `typescript` 只写在 `base` 层，否则版本不一致时 [生成会报错](#compose)。

### ruleo 自己的模板仓库怎么跟上 `@ruleo/*` {#upgrade-ruleo}

范围写成 `^0.1.0`，新的 `0.1.x` 不用改模板就能装到。只有出了范围装不到的版本（1.0 之前是 minor，之后是 major）才要改，步骤由模板仓库的 GitHub Actions 完成。从 ruleo 发版到模板升版本号的完整流程如下，粗边框的是要你操作的，其余由 CI 完成：

```mermaid
flowchart TB
  subgraph ruleo [ruleo 仓库：发版]
    code[合并代码到 main<br/>带一份变更说明] --> version[打开或更新「发布」PR<br/>算好版本号和更新日志]
    version --> ship[合并「发布」PR<br/>决定什么时候发] --> publish[检查并发布到 npm<br/>如 0.2.0]
  end
  subgraph templates [模板仓库：跟上新版本]
    query[每天查一次 npm<br/>范围装得到新版本吗？]
    query -->|装得到，如 0.1.5| done[结束，模板不用改]
    query -->|装不到，如 0.2.0| pr[提 PR 改范围<br/>^0.1.0 改成 ^0.2.0]
    pr -->|不想升级| close[关掉 PR<br/>这个版本不再提]
    pr --> approve[批准运行检查<br/>Approve workflows to run]
    approve --> check[verify<br/>生成项目，跑全部检查]
    check -->|没过| fix[往 PR 的分支推修复<br/>会重新检查]
    check -->|通过| merge[合并 PR<br/>新建的项目马上用上 0.2.0]
    merge --> tag[release<br/>再检查一遍，升模板版本号]
  end
  publish --> query
  class code,ship,close,approve,fix,merge ghHit
```

1. `upgrade-ruleo` 每天查一次 npm，需要改时提一个 PR，不会自动合并。不想等就在 Actions 页面手动运行
2. 在 PR 里点「Approve workflows to run」开始检查。CI 开的 PR，GitHub 要求有人点一下才运行
3. 检查没过，说明模板要跟着新版本改，直接往 PR 的分支推提交。不想升级到这个版本就关掉 PR，不会再为它提
4. 合并后 `release` 再检查一遍，通过就建一个 git tag 和 Release，如 `v0.2.0`

模板的版本号只记在 git tag 上，可以用 `--ref v0.2.0` 创建那一版的项目。平时改模板合并到 `main` 也会升：有 `feat` 升 minor，其余升 patch，只改 README 和 CI 不升。
