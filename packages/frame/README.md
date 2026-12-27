# @ruleo/frame

逐帧执行的调度器：所有用它的地方共用一个 `requestAnimationFrame` 循环，每帧按读 DOM → 计算 → 写 DOM 的顺序执行，浏览器每帧只算一次布局。接口和 [Motion 的 frame](https://motion.dev/docs/frame) 一致，一个回调抛错不影响其他回调。

本文只是速查。完整的文档在文档站的「参考 → @ruleo/frame」，源文件在仓库的 [`docs/reference/frame.md`](https://github.com/yue1123/ruleo/blob/main/docs/reference/frame.md)，本地用 `pnpm docs:dev` 查看。

## 使用

```sh
pnpm add @ruleo/frame
```

```ts
import { frame, cancelFrame } from '@ruleo/frame'

frame.read(measure) // 读 DOM
frame.update(compute) // 计算
frame.render(apply) // 写 DOM
frame.update(tick, true) // 每帧都执行
cancelFrame(tick) // 取消，要传同一个函数
```

回调拿到 `{ delta, timestamp }`。测试里用 `vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })` 和 `vi.advanceTimersToNextFrame()` 一帧一帧地推进。

## 维护

目录结构、和 Motion 对照的测试、升级 motion-dom，见 [维护 @ruleo/frame](https://github.com/yue1123/ruleo/blob/main/docs/contributing/frame.md)。
