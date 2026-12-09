# @ruleo/frame

逐帧执行的调度器。页面上所有用它的地方共用一个 `requestAnimationFrame` 循环，每帧按 **读 → 计算 → 写** 的顺序执行，所有组件的读都排在写前面，浏览器每帧只算一次布局。接口和 [Motion 的 frame](https://motion.dev/docs/frame) 一致。原理（带动画演示）见 [逐帧执行的工作原理](/design/frame/how-it-works)，为什么自己实现见 [架构决策](/design/decisions/frame)。

```ts
import { frame, cancelFrame } from '@ruleo/frame'

let progress = 0
frame.read(() => {
  progress = content.scrollTop / content.scrollHeight
})
frame.render(() => {
  bar.style.transform = `scaleX(${progress})`
})
```

::: tip 先想想要不要逐帧执行
显示隐藏、展开收起、hover 这类界面动画，用 CSS transition、Vue 的 `<Transition>` 或 `element.animate()`：浏览器能在主线程之外执行，比任何逐帧的 JS 都流畅。跟随指针、拖拽、滚动联动、canvas 这类每帧都要算的，才用 `@ruleo/frame`。
:::

## API {#api}

| 写法                                 | 做什么                                               |
| ------------------------------------ | ---------------------------------------------------- |
| `frame.read(callback, keepAlive?)`   | 下一帧读 DOM：量尺寸、位置、滚动距离                 |
| `frame.update(callback, keepAlive?)` | 下一帧计算：根据读到的值和时间算出要写的值，不碰 DOM |
| `frame.render(callback, keepAlive?)` | 下一帧写 DOM：改样式、类名、属性                     |
| `cancelFrame(callback)`              | 取消上面安排的回调，包括每帧都执行的，要传同一个函数 |

- 三个方法都返回传入的 `callback`，取消时用
- 第二个参数为 `true` 时每帧都执行，直到 `cancelFrame`
- 同一个函数在同一步里只排一次，重复安排不会执行两次
- 回调拿到 `{ delta, timestamp }`：`timestamp` 是这一帧的时间戳；`delta` 是距离上一帧的毫秒数，循环刚启动时按 60fps 算，最大 40（切回标签页时不会一下子跳很大）；`cancelFrame(tick)` 后在同一段同步代码里马上 `frame.update(tick, true)` 重新安排，不算重新启动，`delta` 接着上一帧算。量帧率要用 `timestamp`，见 [测量帧率](#fps)

### 一帧里的顺序 {#order}

- 每帧先执行所有的 `read`，再执行所有的 `update`，最后执行所有的 `render`
- 在某一步的回调里安排**后面的步骤**，这一帧就执行（`read` 里安排 `render`）；安排**同一步或前面的步骤**，下一帧执行
- 没有回调要执行时循环停下，不再申请新的帧

### 出错时 {#errors}

一个回调抛错，错误交给 `reportError`：和没有捕获的错误一样出现在控制台、触发 `window.onerror`，错误监控照常能收到。同一帧剩下的回调和之后的帧照常执行，每帧都执行的回调下一帧也照样执行。

## 在组件里用 {#component}

每帧都执行的回调，写成具名函数，组件卸载时取消：

```ts
function update({ delta }: FrameData): void {
  position += speed * delta
}
function render(): void {
  element.value!.style.transform = `translateX(${position}px)`
}

onMounted(() => {
  frame.update(update, true)
  frame.render(render, true)
})
onBeforeUnmount(() => {
  cancelFrame(update)
  cancelFrame(render)
})
```

写成内联箭头函数（`frame.update(() => …, true)`）就拿不到同一个函数，取消不了。完整的例子见 `apps/vue-playground/src/composables/useFollowPointer.ts`。

## 测量帧率 {#fps}

做帧率计也用 `frame.update`，不用直接调 `requestAnimationFrame`。每秒数一次过了几帧，只读时间的部分放 `update`，写到页面上的部分放 `render`：

```ts
import { frame, cancelFrame, type FrameData } from '@ruleo/frame'

const meter = { frames: 0, since: 0, fps: 0 }

function sample({ timestamp }: FrameData): void {
  if (meter.since === 0) meter.since = timestamp
  meter.frames += 1
  const elapsed = timestamp - meter.since
  // 切到后台标签页时 rAF 会暂停，切回来的第一段间隔很长，丢掉重新计
  if (elapsed > 2000) {
    meter.frames = 0
    meter.since = timestamp
    return
  }
  if (elapsed >= 1000) {
    meter.fps = (meter.frames * 1000) / elapsed
    meter.frames = 0
    meter.since = timestamp
  }
}

function show(): void {
  label.textContent = `${Math.round(meter.fps)} fps`
}

frame.update(sample, true)
frame.render(show, true)

// 不用了就取消，循环没有别的回调时会自己停下
cancelFrame(sample)
cancelFrame(show)
```

- **用 `timestamp` 自己算间隔，不要用 `delta`**：`delta` 是给动画用的，限制在 1–40ms 之间，循环刚启动时固定按 60fps 算。真实一帧 100ms（10fps）时它只给 40，算出来是 25fps，卡顿被掩盖了
- `timestamp` 就是原生 `requestAnimationFrame` 传进来的时间戳，所有回调共用一次 rAF，量出来的帧率和自己调 rAF 一样
- 帧率计开着时每帧都有回调，循环不会停下，这是帧率计本身的性质，自己调 rAF 也一样

::: details 想知道哪一帧卡了、卡在哪里
帧率只能说明卡没卡。要找出具体是哪一帧超时、哪段脚本拖慢的，用 `PerformanceObserver` 观察 `long-animation-frame` 条目（Chrome 123 起支持），它会列出这一帧里执行过的脚本和各自的耗时。
:::

要测的正是浏览器自己的 rAF 调度、不想经过任何封装时，才直接调 `requestAnimationFrame`，写法见下面的 [lint 规则](#lint)。

## 测试 {#testing}

用 Vitest 的假计时器一帧一帧地推进：

```ts
vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
const wrapper = mount(MyComponent)
vi.advanceTimersToNextFrame()
expect(/* 第一帧之后的状态 */)
```

`@ruleo/frame` 每次需要下一帧时才取 `requestAnimationFrame`，所以组件已经加载、之后才装上的假计时器也能接管。卸掉假计时器后，要等下一次安排回调时才改用真的：之前向假计时器申请的那一帧不会来，只剩每帧都执行的回调时循环会停住。所以在卸掉假计时器之前先卸载组件（取消每帧都执行的回调），下一个用例重新装上假计时器、挂载组件时就会正常申请。

## 和 Motion 的不同 {#motion}

用法相同，照着 Motion 的文档写不会错。几处不同都是有意的，见 [架构决策：和 Motion 不同的地方](/design/decisions/frame#和-motion-不同的地方)。项目以后改用 Motion 做动画时，把 `@ruleo/frame` 换成 `motion` 的 import 即可。

## lint 规则 {#lint}

`@ruleo/eslint-config` 默认禁止直接调用 `requestAnimationFrame`、`cancelAnimationFrame`（包括 `window.requestAnimationFrame` 等写法），报错提示改用 `@ruleo/frame`。确实要直接用时（比如只往 canvas 上画、不读写 DOM，或者要测浏览器自己的 rAF 调度），写 `eslint-disable` 并说明原因：

```ts
// eslint-disable-next-line no-restricted-globals -- 测浏览器原生 rAF 的调度间隔，不能经过 @ruleo/frame
requestAnimationFrame(tick)
```
