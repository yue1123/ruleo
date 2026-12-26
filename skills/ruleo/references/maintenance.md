# self-update、changelog、bug、completion

这几个多半是用户自己用的，用户要求时再运行。

## 更新 ruleo

```sh
pnpm ruleo self-update --check      # 只查有没有新版本
pnpm ruleo changelog                # 当前版本的更新日志，--since 1.2.0 看从那以后的
```

- 装在项目里的：`self-update` 不会更新，报错里给出该运行的命令。那会改 `package.json` 和 lockfile、影响整个团队，由用户决定
- 全局装的：`ruleo self-update` 更新到最新

## ruleo 自己出错

报错后面写着「这多半是 ruleo 自己的问题」时，整理成 issue：

```sh
pnpm ruleo bug --last
```

由 agent 运行时只输出内容和新建 issue 的地址，不打开浏览器，也不会提交。里面可能有公司内部的地址和项目名，交给用户看过再发。

写着「这是插件「名字」出的错」的，找那个插件的维护者，不用这条命令。

加 `--debug` 看每一步做了什么、用的是哪一份 ruleo，报错带堆栈。

## 命令补全

```sh
pnpm ruleo completion
```

会改用户家目录里的 shell 启动文件，用户要求时才运行。只对直接敲的 `ruleo` 生效，对 `pnpm ruleo` 不生效。
