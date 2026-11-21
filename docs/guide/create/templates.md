# 维护模板仓库

模板放在一个独立的 git 仓库里（下面叫「模板仓库」），`create-ruleo` 运行时拉取它。这一页讲模板仓库怎么组织、怎么改模板、改完怎么验证。

## 仓库结构 {#structure}

```
templates.json        清单：格式版本 + 每个模板用到的层
layers/<层>/          几个模板共用的文件
templates/<模板>/     这个模板独有的文件
README.md 等          模板仓库自己的文件，不会进入生成的项目
```

只有 `layers/` 和 `templates/` 下的文件会进入生成的项目。

`templates.json` 的例子：

```json
{
  "schemaVersion": 1,
  "templates": {
    "vue-app": {
      "description": "Vue 应用（Vite + Vue Router + Pinia）",
      "layers": ["base", "eslint", "stylelint", "depcheck", "vitest"]
    }
  }
}
```

每个字段的含义见 [create-ruleo 参考：templates.json](/reference/create#manifest)。

## 生成项目时怎么组合 {#compose}

CLI 按 `layers` 的顺序依次叠加 `layers/<层>/` 下的文件，最后叠加 `templates/<模板>/`：

```mermaid
flowchart TB
  subgraph layers["layers/：按 layers 的顺序叠加"]
    direction LR
    base --> eslint --> stylelint --> depcheck --> vitest
  end
  layers --> tpl["templates/vue-app"] --> out[生成的项目]
  class tpl ghHit
```

叠加时只有两条规则：

1. **`package.json` 深合并。** 每个层可以有自己的 `package.json`，只写这个层需要的脚本和依赖。合并时对象逐个键合并，数组合并去重。同一个键在两个地方写了不同的值时报错，不会让后面的覆盖前面的。子目录里的 `package.json`（比如 monorepo 模板的 `packages/ui/package.json`）按路径分别合并。
2. **其他文件只能出现在一处。** 两个层里有同名文件时报错，不会互相覆盖。

```
package.json 的 devDependencies.typescript 在层 base 和层 vitest 里写了不同的值，只在其中一处写它。
```

```
.gitignore 同时出现在层 base 和模板 vue-app 里，只能放在其中一处（只有 package.json 会合并）。
```

另外，`.DS_Store`、`Thumbs.db`、`node_modules`、`.git` 不会被复制，直接读本地工作区时混进来的这些杂物也不会进入生成的项目。模板里不能有符号链接，遇到时报错，要换成普通文件。

重复时报错而不是覆盖，是为了让冲突暴露出来：静默覆盖时，你改了一个层，却可能发现某个模板根本没用上你的改动。

生成之后，根目录 `package.json` 的 `name` 会改成项目名，`dependencies`、`devDependencies` 等字段按字母排序。除此之外 CLI 不改写任何内容，模板里写的就是生成出来的。

## 文件放在层里还是模板里 {#layer-or-template}

| 放在层里                                                                                                           | 放在模板里                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 和框架无关、几个模板都一样的：`.gitignore`、`.prettierrc`、`lefthook.yml`、`.oxlintrc.json`、`stylelint.config.ts` | 按框架不同的：`eslint.config.ts`（`vue: true` 还是 `react: true`）、`.dependency-cruiser.ts`（`framework`）、`vite.config.ts`、`tsconfig.json` |
| 某个工具的依赖和脚本（写在层的 `package.json` 里）                                                                 | 业务代码：`src/`、`index.html`                                                                                                                 |

现有的层：

| 层          | 内容                                                                                    |
| ----------- | --------------------------------------------------------------------------------------- |
| `base`      | TypeScript、Prettier、lefthook（`@ruleo/lefthook-config`）、`.gitignore`、`prepare` 脚本 |
| `eslint`    | oxlint + ESLint 的依赖和 `lint` / `lint:fix` 脚本、`.oxlintrc.json`                     |
| `stylelint` | Stylelint 的依赖和 `lint:style` 脚本、`stylelint.config.ts`                             |
| `depcheck`  | dependency-cruiser 的依赖和 `depcheck` 脚本                                             |
| `vitest`    | Vitest、jsdom、jest-dom 的依赖和 `test` 脚本、`src/test-setup.ts`                       |

一个文件好几个模板都要、但内容各不相同时（比如 `.vscode/extensions.json`，Vue 模板推荐 Vue 扩展，React 模板不推荐），由各模板自己提供，不要放进层里。只有 `package.json` 会合并。

## 质量工具不做成开关 {#no-switches}

一个模板用哪些工具，就是它的 `layers` 里写了哪些，使用者在创建时不能关掉。新增模板时，按项目类型决定需要哪些层，比如工具库没有样式，就不加 `stylelint` 层；不要为了「让使用者可以选」而拆出带和不带某个工具的两个模板。原因见 [架构决策：创建项目](/design/decisions/create)。

## 改完怎么验证 {#verify}

### 直接读工作区 {#local}

`--source` 指向本地的模板仓库目录、并且不写 `--ref` 时，CLI 直接读工作区的文件，改了不用先提交：

```sh
create-ruleo my-app --template vue-app --source ../fe-templates
```

写了 `--ref` 时，按 git 提交拉取，和使用者拉远端仓库的行为一致，适合确认提交后的结果：

```sh
create-ruleo my-app --template vue-app --source ../fe-templates --ref my-branch
```

共享包发布之前怎么给生成的项目装依赖，见 [创建项目：共享包发布之前怎么试用](./#before-publish)。

### 每次改模板都要跑通的检查 {#checklist}

在生成的项目里依次确认：

1. `pnpm install` 成功，Git hooks 装上了（`.git/hooks/pre-commit` 存在）
2. `pnpm verify` 全部通过：模板自带的代码必须能直接过全部检查
3. `pnpm build` 成功
4. `pnpm dev` 打开页面，浏览器控制台没有报错

模板仓库的 CI 计划对每个模板自动跑一遍上面的检查；在那之前要手动确认。

### 模板里容易踩的坑 {#pitfalls}

- **Vue 模板的 tsconfig 要显式包含 `.vue`。** `"include": ["src"]` 匹配不到 `.vue` 文件，Vite 的 `resolve.tsconfigPaths` 就不会处理 `.vue` 里的导入。`@ruleo/vite-config` 会在启动、测试、构建时直接报错，提示加上 `"src/**/*.vue"`，见 [处理 Vite 报错](../vite/fixing#vue-include)
- **应用内的导入不要带 `.ts` 后缀。** 应用的 tsconfig 没有开 `allowImportingTsExtensions`，写 `@/router/index.ts` 会让类型检查失败，写成 `@/router`
- **`vitest` 层要求有 `src/test-setup.ts`。** `@ruleo/vite-config` 的 `testing()` 默认加载这个文件，文件不存在时测试直接报错
- **模板里至少要有一个测试文件。** 没有测试时 `vitest run` 会失败，`pnpm verify` 跟着失败

## 依赖版本 {#versions}

依赖版本写在各层和各模板的 `package.json` 里，CLI 不会改写。升级依赖就是改模板仓库里的版本号，合并后新建的项目就用上新版本。已经生成的项目不受影响，由项目自己升级。

同一个依赖只在一个地方写版本。比如 `typescript` 写在 `base` 层，其他层和模板不要再写，否则版本不一致时生成会报错（见 [生成项目时怎么组合](#compose)）。

## 修改清单格式 {#schema-version}

`templates.json` 的 `schemaVersion` 是清单格式的版本，现在是 `1`。只在清单的结构变了、旧版 CLI 读不懂时才加一，同时发布支持新格式的 CLI。旧版 CLI 读到更新的格式会报错，提示使用者升级，而不是生成一个错误的项目。只是新增模板、改层的内容，不需要改 `schemaVersion`。
