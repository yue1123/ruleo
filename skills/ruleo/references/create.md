# create、upgrade-template：从模板创建和升级项目

## 创建

没有终端时不提问，目录、模板都要写：

```sh
pnpm ruleo create my-app --template vue-app
```

- 还没有项目时用全局的 `ruleo create`，或者 `pnpm create @ruleo`，参数一样
- 不知道有哪些模板时，照上面写但去掉 `--template`：报错里列出全部模板，不会建出东西
- 没写 `--source`、也没配置过时，用 ruleo 公开的模板仓库（GitHub 上的 yue1123/ruleo-templates）。用户提到团队有自己的模板时，问清楚地址再写 `--source <git 地址>`，不要猜
- 目录名就是项目名：小写字母、数字和 `-`。目录要不存在或是空的
- 不支持 `--patch`

创建好以后进到目录里运行 `pnpm install`，再跑一次项目的完整检查。

## 跟上新的模板

只能在用 `create` 创建的项目里用（根目录 `ruleo.config.ts` 有 `template`），把模板后来的改动合并进来，项目自己的改动保留：

只想知道有没有更新时运行 `pnpm ruleo upgrade-template --check`：不改文件，给出两个版本和对比的链接（认不出平台时没有）。有更新也不要自己升，问过用户再往下做。

1. 工作区要干净：有没提交的改动先提交或挪走，别混在一起
2. 先看会改什么，不写文件：`pnpm ruleo upgrade-template --patch`
3. 升级：`pnpm ruleo upgrade-template`
4. 退出码 `1` 表示有冲突：**能合并的已经写进文件了，不要重新运行**。冲突登记在 git 里，没处理完提交不了：
   - `pnpm ruleo upgrade-template --conflicts` 列出还没处理完的，每处给出原来的模板、新的模板和项目各是什么
   - 留着项目自己的改动，再补上模板的更新；说不准要哪边时问用户，不要猜
   - `package.json` 现在留着项目的值，要不要跟模板自己判断
   - 处理好一个就 `git add` 那一个文件，不要用 `git add -A`、`git commit -a`：没处理的也会被当成处理好了
   - 工具生成的文件不合并，重新生成一次
5. `pnpm install`，再跑一次项目的完整检查

升级会改到 lint、tsconfig、hooks 这些关键配置，提交前让用户看过。`--ref` 指定升到模板的哪个版本。

输出里说「起始代码项目已经改过，没有更新」的那几个不用处理：告诉用户模板改了什么，要不要跟由用户决定。

用户说「处理模板升级的冲突」时，从 `--conflicts` 开始，不要重新升级。
