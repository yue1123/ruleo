# 维护 @ruleo/frame

本页写给修改 `packages/frame` 的人。只是在项目里使用的话，见 [@ruleo/frame 参考](/reference/frame)。

## 目录结构 {#structure}

```
packages/frame/
├── src/
│   ├── index.ts              # 入口：创建共用的循环，导出 frame、cancelFrame 和类型
│   └── loop.ts               # 循环的实现：createFrameLoop()，测试里每个用例新建一个
└── test/
    ├── helpers.ts            # 手动推进的 requestAnimationFrame
    ├── loop.test.ts          # 执行顺序、每帧都执行、取消、出错、两帧间隔、换掉 rAF
    ├── motion.test.ts        # 和 Motion（motion-dom）跑同样的场景，结果要相同；不同的地方各有用例
    ├── fake-timers.test.ts   # 使用方的写法：Vitest 假计时器 + vi.advanceTimersToNextFrame()
    └── package.test.ts       # 打包后安装运行一帧，产物不引用其他模块
```

```sh
pnpm --filter @ruleo/frame test
pnpm verify   # 改完必须跑
```

## 约定 {#conventions}

- **接口跟着 Motion 走。** 只实现 [Motion 文档](https://motion.dev/docs/frame) 里写了的部分。要加新的步骤或参数时，先看 Motion 的 `motion-dom/src/frameloop/` 怎么定义，名字和行为保持一致，再在 `motion.test.ts` 里加一个两边对照的场景
- **和 Motion 不同的地方要有理由**，写进 `src/loop.ts` 开头的注释、`motion.test.ts` 的「不同」用例和 [架构决策](/design/decisions/frame) 的对照表
- **`src/` 里的相对导入不带 `.ts` 后缀。** 仓库里的应用（如 `playground/vue`）直接引用源码，用它们自己的 tsconfig 检查，没有开 `allowImportingTsExtensions`。带了后缀时本包的类型检查报 TS5097，去掉后缀即可，不要照报错去开这个选项：本包开了能过，应用那边照样报错。测试文件照常带后缀
- **每次需要下一帧时才解析全局的 `requestAnimationFrame`**（直接写全局名字，不要在模块顶层存下来），这是测试里假计时器能接管的前提；`fake-timers.test.ts` 守着。全局的 rAF 换过之后，只在下一次安排回调时用新的重新申请，没有主动发现的入口（Motion 也没有）；换过之后一直不安排回调时循环会停住，`loop.test.ts` 记录了这个行为
- **`motion.test.ts` 里 Motion 的时间取自 `performance.now()`**，测试把它换成手动 rAF 的时钟，比较 `delta` 的场景两边才对得上
- `src/loop.ts` 是唯一直接调用 rAF 的地方，本包的 `eslint.config.ts` 只对它关掉 `no-restricted-globals`

## 升级 motion-dom {#upgrade}

`motion-dom` 只是开发依赖，用来对照。升级后 `motion.test.ts` 失败，说明 Motion 改了行为：

- 「一样」的场景失败：看 Motion 的 changelog，决定跟着改还是记为新的不同之处
- 「不同」的用例失败（比如 Motion 修好了抛错停掉循环的问题）：更新对照表，并重新评估 [还要不要自己实现](/design/decisions/frame#代价与约束)
