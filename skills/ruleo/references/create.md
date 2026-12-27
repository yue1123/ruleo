# create、upgrade-template：从模板创建和升级项目

## 创建

没有终端时不提问，目录、模板都要写；模板仓库没有默认的，没配置过也要写：

```sh
pnpm ruleo create my-app --template vue-app --source git@git.example.com:web/templates.git
```

- 还没有项目时用全局的 `ruleo create`，或者 `pnpm create @ruleo`，参数一样
- 不知道有哪些模板时，照上面写但去掉 `--template`：报错里列出全部模板，不会建出东西
- 模板仓库的地址问用户，不要猜
- 目录名就是项目名：小写字母、数字和 `-`。目录要不存在或是空的
- 不支持 `--patch`

创建好以后进到目录里运行 `pnpm install`，再跑一次项目的完整检查。

## 跟上新的模板

只能在用 `create` 创建的项目里用（根目录 `ruleo.config.ts` 有 `template`），把模板后来的改动合并进来，项目自己的改动保留：

只想知道有没有更新时运行 `pnpm ruleo upgrade-template --check`：不改文件，给出两个版本和对比的链接（认不出平台时没有）。有更新也不要自己升，问过用户再往下做。

1. 工作区要干净：有没提交的改动先提交或挪走，别混在一起
2. 先看会改什么，不写文件：`pnpm ruleo upgrade-template --patch`
3. 升级：`pnpm ruleo upgrade-template`
4. 退出码 `1` 表示有冲突：**能合并的已经写进文件了，不要重新运行**。按输出逐个处理：
   - 文件里有冲突标记的，合并两边再删掉标记
   - `package.json` 冲突时留着项目的值，输出里写着模板改成了什么，自己判断要不要跟
   - 工具生成的文件不合并，重新生成一次
5. `pnpm install`，再跑一次项目的完整检查

升级会改到 lint、tsconfig、hooks 这些关键配置，提交前让用户看过。`--ref` 指定升到模板的哪个版本。
