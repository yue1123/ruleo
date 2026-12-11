# 维护 Tailwind 工具类

本页写给修改 `packages/tailwind-utilities` 的人。只是在项目里使用的话，见 [接入 Tailwind 工具类](/guide/tailwind)。

## 目录结构 {#structure}

```
packages/tailwind-utilities/
├── src/
│   ├── index.css        # 入口：按功能引入下面的文件
│   └── hit-area.css     # 热区 hit-x-* / hit-y-* / hit-* / debug-hit
└── test/
    ├── helpers.ts       # 用真实的 Tailwind 编译器生成 CSS
    ├── hit-area.test.ts # 热区：每种写法的输出、不生成 CSS 的写法、完整输出快照
    └── package.test.ts  # 打包后用包名 @import，输出与源码一致
```

本包只有 CSS，不构建，发布的就是 `src/`。`typecheck` 和 `lint` 只检查测试代码。

常用命令（在仓库根目录执行）：

```sh
pnpm --filter @ruleo/tailwind-utilities test       # 跑本包的测试
pnpm --filter @ruleo/tailwind-utilities test -u    # 确认快照变化合理后更新快照
pnpm verify                                    # 改完必须跑
```

## 新增一个工具类 {#new-utility}

1. 在 `src/` 下新建一个 CSS 文件，文件开头的注释写清用法和每个写法的原因；在 `src/index.css` 里引入
2. 在 `test/` 加用例：每种写法生成什么、哪些写法不应该生成任何 CSS（Tailwind 对认不出的写法静默忽略，这类用例能发现 `--value()` 写错）
3. 需要在浏览器里才能确认的行为（点击、层叠），在浏览器里实测一次再提交：编译出一个 HTML，用 `document.elementFromPoint` 检查点到的元素
4. 在 [参考](/reference/tailwind/hit-area) 下加一页，在 [指南](/guide/tailwind) 的功能表和「告诉 agent 怎么用」里各加一行，同步更新包里的 README

## 测试为什么要经过 optimize {#optimize}

`@utility` 里有嵌套规则（`&::after`）时，Tailwind 编译器的直接输出是嵌套的 CSS；Tailwind 的 Vite / PostCSS 插件会再经过 Lightning CSS 展开嵌套、改写写法（`::after` 变成 `:after`、单引号变成双引号）。测试的 `build()` 也走这一步，检查的是使用方实际拿到的 CSS。
