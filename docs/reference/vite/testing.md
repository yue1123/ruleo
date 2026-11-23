# 测试配置

`testing()` 给 Vitest 补上约定的默认值。它从单独的入口引入，不用 Vitest 的项目不需要它：

```ts
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [react(), conventions(), testing()],
})
```

测试配置写在 `vite.config.ts` 里，不需要另外的 `vitest.config.ts`。

## 默认值

| 字段          | 默认值                       | 为什么                                                                |
| ------------- | ---------------------------- | --------------------------------------------------------------------- |
| `environment` | `'jsdom'`                    | 组件测试需要 DOM；jsdom 和浏览器的行为最接近，社区资料也最多          |
| `globals`     | `true`                       | 测试里直接写 `describe`、`it`、`expect`，和 Jest 的写法一致           |
| `include`     | `['src/**/*.test.{ts,tsx}']` | 测试和源文件放在一起：`Button.tsx` 旁边放 `Button.test.tsx`           |
| `setupFiles`  | `['./src/test-setup.ts']`    | 每个测试文件之前运行，通常用来引入 `@testing-library/jest-dom` 的断言 |

`environment: 'jsdom'` 需要项目自己安装 `jsdom`；`globals: true` 需要在 tsconfig 的 `types` 里加 `vitest/globals`，否则编辑器不认识 `it`、`expect`（见 [接入项目](/guide/vite/setup#types)）。

## 改默认值

直接写原生的 `test` 字段，写了的字段以你的为准，没写的仍用默认值：

```ts
/// <reference types="vitest/config" />
// …import 不变

export default defineConfig({
  plugins: [react(), conventions(), testing()],
  test: {
    // 只改这一项，globals、include、setupFiles 仍是默认值
    environment: 'happy-dom',
  },
})
```

第一行是 Vitest 要求的，没有它 TypeScript 不认识 `test` 字段，见 [Vite 常见问题](/guide/vite/faq#test-type)。

常见的几种：

| 想要                   | 写法                                                  |
| ---------------------- | ----------------------------------------------------- |
| 不需要 setup 文件      | `test: { setupFiles: [] }`                            |
| setup 文件放在别处     | `test: { setupFiles: ['./tests/setup.ts'] }`          |
| 测试放在 `tests/` 目录 | `test: { include: ['tests/**/*.test.ts'] }`           |
| 纯逻辑的包，不需要 DOM | `test: { environment: 'node' }`，这时也不用安装 jsdom |

注意 `include`、`setupFiles` 这类数组是**整个替换**，不是追加：写了 `include: ['tests/**/*.test.ts']`，`src/` 下的测试就不再运行。两处都要时写全：`include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts']`。

## setup 文件不存在时 {#missing-setup}

用默认的 `setupFiles` 而文件不存在时，跑测试会直接报错（实际运行得到，省略了调用栈）：

```
⎯⎯⎯⎯⎯⎯⎯ Startup Error ⎯⎯⎯⎯⎯⎯⎯⎯
ConventionsError: 找不到测试的 setup 文件 ./src/test-setup.ts：新建这个文件，或在 vite.config.ts 里写 test.setupFiles 指向实际路径（不需要时写 []）
```

按提示新建 `src/test-setup.ts`，或者写 `test: { setupFiles: [] }`。不要留一个空文件，空文件过不了 lint。

这个检查只在 Vitest 里进行。`pnpm dev`、`pnpm build` 不检查，用 `vite build --mode test` 构建测试环境时也不会报这个错。
