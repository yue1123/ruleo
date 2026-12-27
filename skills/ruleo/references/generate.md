# generate：用生成器新建代码

页面、组件、接口模块这类常用代码，放哪个目录、叫什么、里面怎么写，由团队模板仓库里的生成器决定。新建这类文件之前先看有没有对应的生成器，有就用它，不要照着别的文件手写一份。

有哪些生成器因项目而异，下面的 `page`、`component` 只是例子。

## 流程

1. 看有哪些生成器、每个怎么用：

   ```sh
   pnpm ruleo generate list
   ```

   ```
     page  新建一个页面（约定式路由，src/pages/ 下）
       用法  pnpm ruleo generate new page 'users/[id]' --set title=<值>
       名字  页面路径，相对 src/pages/，不带扩展名
       写到  目标包的目录，按包的框架选 vue 版本
       选项  --set title=<值>            页面标题（必填）
             --set layout=default|blank  页面布局（默认 default）
   ```

   「用法」那行能直接照着改。加 `--json` 时在 `items[0].data.generators` 里，每个生成器有名字的写法（`name.pattern`、`name.example`）和选项的可选值（`options.<选项>.choices`、`required`、`default`）。

2. 拿不准会生成什么时，先预览，不写文件：

   ```sh
   pnpm ruleo generate new page orders/index --set title=订单 --patch
   ```

3. 生成：

   ```sh
   pnpm ruleo generate new page orders/index --set title=订单
   ```

   ```
   ✓ generate new（generate）

     新建  src/pages/orders/index.vue
   ```

4. 在生成的文件里写业务代码，然后运行 `pnpm ruleo check --changed`。

没有合适的生成器时照项目约定手写，`pnpm ruleo info layers` 告诉你放哪。

## 参数怎么写

- **名字原样当路径用**，写法每个生成器不同：有的是页面路径（`users/[id]`），有的是「页面目录/组件名」（`users/UserCard`）。照 `generate list` 的例子写
- 名字里有 `[ ]`、`( )` 时加引号，不然 zsh 当成通配符：`pnpm ruleo generate new page 'users/[id]' --set title=用户`
- 选项写成 `--set 选项=值`，几个选项写几次。值里有空格时整个加引号：`--set 'title=Order list'`
- 标了「必填」的要问清楚或从用户的需求里得出，不要填占位的内容
- **monorepo 里写到哪个包**：默认是当前目录所在的包。在根目录运行时加 `--package`，写完整的包名或目录，不能像 `run` 那样写短名：`pnpm ruleo generate new page orders/index --set title=订单 --package packages/web`
- 不要漏掉 `new`：写成 `generate page …` 会报没有这个子命令

## 结果

| 输出                                 | 退出码 | 意思和下一步                                                                               |
| ------------------------------------ | ------ | ------------------------------------------------------------------------------------------ |
| `新建`                               | `0`    | 写好了                                                                                     |
| `已存在且相同`                       | `0`    | 内容和要生成的一样，没有动。同一条命令可以放心重复运行                                     |
| `换一个名字，或先删掉、挪走这个文件` | `1`    | 冲突：已有的文件内容不同。这次**一个文件都没写**。换名字，或问用户原来的留不留，不要自己删 |

它只新建，从不修改已有文件：要在别处登记的（导出、菜单、mock）自己补上。

## 报错

报错第一行就是改法，照着改命令再运行。常见的：

| 报错开头                                | 怎么办                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------- |
| `换一个名字：… 不符合写法 …`            | 按后面的说明和例子改名字。规则来自模板仓库或项目配置，不要去放宽它            |
| `加上 --set title=<值>`                 | 漏了必填的选项                                                                |
| `把 --set layout=… 的值改成 …`          | 值不在可选范围里                                                              |
| `把 … 换成 … 中的一个`                  | 没有这个生成器，后面列出了全部                                                |
| `加上 --package <包名或目录>`           | 在 monorepo 根目录，认不出写到哪个包                                          |
| `用 --package 换一个 vue 的包`          | 目标包的 `dependencies` 里没有生成器支持的框架，多半是选错了包                |
| `在 ruleo.config.ts 里写上 generate: …` | 没有配置模板仓库，见下面                                                      |
| 拉取模板仓库失败、检查网络和 VPN        | 告诉用户，可能要连 VPN 或没有仓库权限                                         |
| `generators.json`、模板文件写错         | 问题在模板仓库，不在本项目：告诉用户，要改就见 [generators.md](generators.md) |

## 从哪个模板仓库来

按顺序取第一个有的：命令行的 `--source`（和 `--ref`）→ 根目录 `ruleo.config.ts` 的 `generate.source` → 创建项目时写在 `ruleo.config.ts` 的 `template.source` → ruleo 公开的模板仓库（GitHub 上的 yue1123/ruleo-templates）。用 `ruleo create` 创建的项目不用配置。

团队有自己的模板仓库、又没配置过时，问用户地址（团队还没有的，可以新建一个，见 [generators.md](generators.md)），写进 `ruleo.config.ts`（项目里要装了 `@ruleo/cli`）：

```ts
import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  generate: { source: 'git@git.example.com:web/templates.git', ref: 'v1.2.0' },
})
```

`ref` 写 tag 或 commit，每次生成的结果才一样；不写是 `main`。

项目自己的命名习惯写在 `generate.names`，和模板仓库的规则**都要符合**，只能更严：

```ts
export default defineConfig({
  generate: {
    names: {
      component: {
        pattern: '[a-z0-9-]+/[A-Z][A-Za-z0-9]*Card',
        description: '组件名以 Card 结尾',
        example: 'orders/OrderCard',
      },
    },
  },
})
```

写新的生成器、改模板，见 [generators.md](generators.md)。
