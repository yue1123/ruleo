<script setup lang="ts">
import FrameOrderAnimation from '../../.vitepress/components/frame/FrameOrderAnimation.vue'
</script>

# 逐帧执行的工作原理

只是使用的话读 [@ruleo/frame 参考](/reference/frame) 就够了。想知道它为什么能让动画变快、回调在哪一帧执行时，再读这篇。一帧里事件循环怎么走、强制布局发生在哪里，见 [图解：一帧里的事件循环](./event-loop)。

## 读写分开，一帧只算一次布局 {#read-write}

读 DOM 的尺寸、位置（`offsetWidth`、`getBoundingClientRect`）时，浏览器要给出准确的值。如果在这之前有人改过样式，布局就过期了，浏览器只好当场把整页布局重新算一遍。这叫强制同步布局，是逐帧动画最常见的性能问题。

下面三个组件 A、B、C，每帧都读自己的宽度、算新宽度、写回样式。两种写法做的是同样的 9 件事，只是先后顺序不同：

<FrameOrderAnimation />

各自调 `requestAnimationFrame` 时，每个组件的回调里读写交替，后一个组件每次读，都撞上前一个组件刚写过的样式。`@ruleo/frame` 把所有组件的回调按步骤排好：先执行全部的读，再执行全部的计算，最后执行全部的写。读的时候还没有人写过，布局一直是最新的，整帧只在最后算一次。

组件越多差距越大，实测数据见 [架构决策](/design/decisions/frame#背景)：500 个这样的动画，读写交替每帧要 40ms，分开之后 1.2ms。

## 一帧里发生了什么 {#one-frame}

```mermaid
flowchart TD
  schedule(["组件随时安排回调<br/>frame.read(量尺寸) · frame.update(算) · frame.render(写样式)"])
  schedule --> queues["按步骤放进三个队列<br/>同一个函数在同一步只排一次"]
  queues --> raf["只申请一次 requestAnimationFrame"]
  raf --> read["执行 read 队列里的全部回调"]
  read --> update["执行 update 队列里的全部回调"]
  update --> render["执行 render 队列里的全部回调"]
  render --> paint["浏览器：计算一次布局，绘制"]
  render --> more{"还有要执行的回调？<br/>每帧都执行的、执行中新安排的"}
  more -- 有 --> raf
  more -- 没有 --> idle["循环停下，不再申请帧"]
  class read,update,render ghHit
```

不管页面上有多少个组件在用，整页只有一个循环、每帧只申请一次 `requestAnimationFrame`。没有回调要执行时循环就停下，不会空转。

## 每一步怎么执行 {#one-step}

每一步（read、update、render）都有两个队列：**这一帧执行的**和**下一次执行的**。安排回调时，总是放进「下一次执行的」队列。

```mermaid
flowchart TD
  start([开始执行某一步]) --> swap["两个队列对调：「下一次的」变成「这一帧的」<br/>之后再安排到这一步的，进新的「下一次」队列"]
  swap --> take["按安排的先后，取出一个回调"]
  take --> keep{"每帧都执行？<br/>（第二个参数是 true）"}
  keep -- 是 --> back["先放回「下一次」队列"] --> run
  keep -- 否 --> run["执行回调"]
  run --> err{"抛错了？"}
  err -- 是 --> report["交给 reportError：<br/>控制台和错误监控照样收到"] --> more
  err -- 否 --> more{"还有回调？"}
  more -- 有 --> take
  more -- 没有 --> done([这一步结束，执行下一步])
  class report ghGood
```

从这张图可以推出回调在哪一帧执行：

| 在哪里安排                 | 安排到哪一步                     | 什么时候执行                     |
| -------------------------- | -------------------------------- | -------------------------------- |
| 回调之外（事件、生命周期） | 任意                             | 下一帧                           |
| `read` 的回调里            | `update`、`render`（后面的步骤） | 这一帧：那一步还没开始，队列没换 |
| `render` 的回调里          | `read`、`update`（前面的步骤）   | 下一帧：那一步已经执行过了       |
| 某一步的回调里             | 同一步                           | 下一帧：这一步的队列已经换过了   |
| 第二个参数是 `true`        | —                                | 执行前先放回队列，每帧都执行     |

`cancelFrame` 会把回调从两个队列里都拿掉，所以这一帧还没轮到的回调也能取消。

## 一个回调出错，其他照常 {#errors}

每个回调都单独包在 `try/catch` 里，错误交给 `reportError`：和没有捕获的错误一样出现在控制台、触发 `window.onerror`，但不会打断这一帧剩下的回调。这和原生 `requestAnimationFrame` 的表现一样。

Motion 的 frame 没有这一层：一个回调抛错，整个循环就停了，之后的帧再也不会执行（见 [motiondivision/motion#4134](https://github.com/motiondivision/motion/issues/4134)）。

## 测试里为什么能控制 {#testing}

`requestAnimationFrame` 不是在加载模块时存下来的，而是每次需要下一帧时才去取。所以测试里在组件加载之后才装上的假计时器（`vi.useFakeTimers()`）也能接管，`vi.advanceTimersToNextFrame()` 每调用一次就执行一帧。

假计时器卸掉之后，之前向它申请的那一帧永远不会来。下一次安排回调时，循环发现全局的 `requestAnimationFrame` 换过了，就用新的重新申请，旧的那一帧要是来了也不处理。循环只在安排回调时检查这一点：卸掉假计时器之后一直没有再安排回调的话（比如只剩每帧都执行的回调在跑），循环会停在那里，等到下一次安排回调才接着走。
