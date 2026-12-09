# 逐帧执行：自己实现 @ruleo/frame，接口和 Motion 一致

- 状态：已采纳
- 日期：2026-11-26

## 背景

项目里的动画多了以后，每个组件各自调 `requestAnimationFrame`，在回调里先读布局（`offsetWidth`、`getBoundingClientRect`）再改样式。读写交替时，浏览器每读一次都要先把前一个组件写下的改动算一遍布局。

在 Chrome 158 里实测（每帧从第一个回调开始到最后一个回调结束，含最后一次布局，60 帧取中位数；一帧的预算是 16.7ms）：

| 同时运行的动画 | 各自 rAF、读写交替 | 读写分开（Motion 的 frame） | 读写分开（一个 rAF 里手动先读后写） |
| -------------- | ------------------ | --------------------------- | ----------------------------------- |
| 10             | 0.3 ms             | 0.1 ms                      | 0.1 ms                              |
| 100            | 2.3 ms             | 0.3 ms                      | 0.3 ms                              |
| 500            | 40.5 ms            | 1.2 ms                      | 1.1 ms                              |

只做计算、不碰 DOM 的动画差别很小：1000 个时各自 rAF 每帧 2.6ms，共用一个循环 1.4ms。

结论是：提升来自读写分开，不来自「少调几次 rAF」。手动分开要求所有读写写在同一个回调里，而实际项目里动画分散在不同的组件中，需要一个所有组件共用、按步骤执行的循环。

## 决策

新增共享包 `@ruleo/frame`（`packages/frame/`），只有几十行，接口和 [Motion 的 frame](https://motion.dev/docs/frame) 文档里写的部分一致：

```ts
import { frame, cancelFrame } from '@ruleo/frame'

frame.read(measure) // 读 DOM
frame.update(compute) // 计算
frame.render(apply) // 写 DOM
frame.update(tick, true) // 每帧都执行
cancelFrame(tick)
```

- `@ruleo/eslint-config` 默认禁止直接调用 `requestAnimationFrame` / `cancelAnimationFrame`（包括 `window.` 等写法），报错提示改用 `@ruleo/frame`，普通界面动画先考虑 CSS、`<Transition>`、`element.animate()`
- 模板的依赖里带上它，`AGENTS.md` 写明用法
- `apps/vue-playground` 的 `src/pages/frame/index.vue` 是演示：点跟着指针走，可以让一个回调抛错看循环是否还在

## 原因

### 为什么不直接用 Motion 的 frame

Motion（`motion-dom` 14.14.0）的 frame 体积很小（只引入它时压缩后 1.4 KB），不依赖 React。但实测有两个问题：

- **一个回调抛错，整个循环永久停掉**：同一帧剩下的回调不执行，之后也不再申请新的帧，Motion 自己的动画也跟着停。原生 rAF 下一个回调出错不影响其他回调。维护者在 [motiondivision/motion#4100](https://github.com/motiondivision/motion/pull/4100)（2026-11-19 合并）里提到了这个行为，说明恢复它不属于那次重构。我们在 [motiondivision/motion#4134](https://github.com/motiondivision/motion/issues/4134) 报告了这个问题并附上修法（每个回调单独 try/catch、交给 reportError）
- **测试里的假计时器控制不了**：它在 import 时就存下了 `requestAnimationFrame`，测试里之后才装上的 `vi.useFakeTimers()` 接管不了，只能等真实的帧

另外，文档推荐的入口 `motion` 会顺带安装 framer-motion（9 MB，不进产物），更小的 `motion-dom` 是 Motion 的内部包，接口没有承诺。

在它外面包一层只能解决第一个问题，解决不了第二个。

### 和 Motion 不同的地方

| 情况                                           | `@ruleo/frame`                                                | Motion                           |
| ---------------------------------------------- | ------------------------------------------------------------ | -------------------------------- |
| 回调抛错                                       | 用 `reportError` 报出来，其他回调照常执行（和原生 rAF 一样） | 整个循环停掉                     |
| 测试里 import 之后才装上假计时器               | 能接管                                                       | 接管不了                         |
| 同一步里前面的回调取消后面的                   | 这一帧就不执行                                               | 仍然执行                         |
| 所有回调都取消后                               | 撤回已经申请的那一帧                                         | 那一帧照样执行，什么也不做       |
| 全部取消后，到之后的任务里、下一帧之前重新安排 | 按循环停过算，`delta` 按 60fps 重新算                        | `delta` 接着上一帧算             |
| `timestamp`                                    | rAF 回调拿到的时间戳（这一帧开始的时间）                     | 开始执行时的 `performance.now()` |
| 文档没写的步骤（`preRender` 等）、`frameData`  | 没有                                                         | 有                               |

`packages/frame/test/motion.test.ts` 把两边放在同一组场景里跑：执行顺序、在回调里安排新的回调、每帧都执行、取消、`delta`（包括 `cancelFrame(tick); frame.update(tick, true)` 这样在同一段同步代码里重新启动），结果相同；上表的不同之处也各有用例（假计时器的那一处在 `fake-timers.test.ts`）。

两处时间上的不同是有意保留的：

- **`timestamp` 用 rAF 的时间戳**：它是这一帧开始的时间，同一帧里所有 rAF 回调拿到的都一样，量出来的帧率和自己调 rAF 一致（[测量帧率](/reference/frame#fps) 依赖这一点）；`performance.now()` 是开始执行时的时间，前面的 rAF 回调执行得久，它就跟着往后推
- **撤回那一帧之后的 `delta`**：撤回之后不知道那一帧本来什么时候来，只能约定同一段同步代码里重新安排时接着上一帧算（和 Motion 一样），之后的任务里才安排的按循环停过算。差别只在「还没到下一帧就在别的任务里重新安排」时出现，`delta` 是 16.7 而不是真实间隔，不会让动画跳一大步

### 什么时候改用 Motion

用不用 Motion 做动画是每个项目自己的业务选择。项目决定用 Motion 时，它的动画有自己的循环，两个循环之间的读写顺序没人协调，就该把这个项目里的 `@ruleo/frame` 换成 Motion 的 frame：接口一样，只改 import，再在项目的 ESLint 配置里调整这条规则的提示。

## 代价与约束

- 多维护一个运行时的包：使用方把它放在 `dependencies`；仓库里的应用直接引用源码，所以 `src/` 里的相对导入不带 `.ts` 后缀
- 只实现 Motion 文档里公开的部分。需要更多步骤（比如布局动画要的 `preRender`）时再加，加之前先看 Motion 是怎么定义的，保持一致
- 文档站首页的 canvas 动画直接调 rAF（只往画布上画、不读写 DOM），在文件里关掉了这条规则并写明原因
- Motion 修复了抛错的问题（跟踪 [#4134](https://github.com/motiondivision/motion/issues/4134)）、并且不再在 import 时存下 rAF 之后，可以重新评估是否改用它
