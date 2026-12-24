# 日常开发流程

同一套规则在四个地方运行：写代码时、提交时、手动跑完整检查时、合并前的 CI。越靠前越快、范围越小，越靠后越完整。

```mermaid
flowchart LR
  editor([编辑器<br/>当前文件，实时]) --> commit([git commit<br/>暂存的文件，几秒]) --> verify([pnpm verify<br/>整个项目]) --> ci([CI<br/>合并前的完整检查])
```

## 走一遍 {#example}

下面在 [快速开始](./getting-started) 生成的项目里实际走一遍。

### 能自动修的，提交时修好 {#auto-fix}

新建 `src/utils/format.ts`，故意留一个没用到的 import，字符串用加号拼接：

```ts
import { ref } from 'vue'

export function formatPrice(value: number): string {
  return '¥' + value.toFixed(2)
}
```

```sh
git add -A
git commit -m 'feat: 新增价格格式化'
```

提交成功，hooks 没有输出任何内容。提交进去的文件已经修好了：

```ts
export function formatPrice(value: number): string {
  return `¥${value.toFixed(2)}`
}
```

在编辑器里保存文件时，也会做同样的修复。

### 修不了的，提交时拦下 {#blocked}

再建一个 `src/utils/money.ts`，参数写成 `any`：

```ts
export function toCents(amount: any): number {
  return Math.round(amount * 100)
}
```

这次提交被拦下：

```
ESLint 检查未通过（能自动修复的已修复），剩下的问题：

<项目>/src/utils/money.ts
  1:33  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

✖ 1 problem (1 error, 0 warnings)

exit status 1
🥊 eslint: 可自动修复的问题已修复，剩下的按上面的报错手动修改后重新 git add
```

最后一行写明了下一步。把 `any` 改成 `number`，重新 `git add` 再提交，就通过了。

### 要看整个项目的，完整检查时报出 {#full-check}

有些问题要读完整个项目才能发现，提交时不查。比如在组件里直接调用请求函数：

```ts
// src/api/user.ts
export async function fetchUser(id: string): Promise<string> {
  const response = await fetch(`/api/users/${id}`)
  return response.text()
}
```

```vue
<!-- src/components/UserCard.vue -->
<script setup lang="ts">
import { fetchUser } from '@/api/user'

const user = await fetchUser('1')
</script>

<template>
  <p>{{ user }}</p>
</template>
```

提交能通过。跑 `pnpm verify` 时，依赖检查会报出来：

```
  error components-not-to-api: src/components/UserCard.vue → src/api/user.ts
    components 不能直接调用 api。请在 composables/ 中封装成 useXxx（服务端数据可用
    @tanstack/vue-query），或放进 Pinia store 的 action，再在组件里使用。
```

输出里还有几条 `no-unused-files` 警告（这几个示例文件还没有被引用），这里略去。

所以改完代码后，记得跑一次 `pnpm verify`。

## 每道关卡跑什么 {#matrix}

| 在哪里        | 范围         | 跑什么                                                                                   | 会改文件吗             |
| ------------- | ------------ | ---------------------------------------------------------------------------------------- | ---------------------- |
| 编辑器        | 当前文件     | lint、样式检查、类型检查，实时提示                                                       | 保存时自动修复、格式化 |
| `git commit`  | 暂存的文件   | lint、样式检查、格式化、提交信息等；类型检查查整个项目                                   | 修复后直接进入这次提交 |
| `git push`    | 要推送的提交 | 有没有合并提交，见 [保持提交历史是一条直线](./git-hooks/linear-history)                  | 不改，只检查           |
| `pnpm verify` | 整个项目     | 类型检查、lint、样式检查、依赖检查、未使用代码、界面文案、测试、用真实浏览器打开每个页面 | 不改，只检查           |
| CI            | 整个项目     | 和 `pnpm verify` 相同，再把这次改动影响到的测试重复跑 10 遍                              | 不改，只检查           |

只暂存了一部分文件时，提交会要求先处理其余的改动，见 [Git hooks：日常使用](./git-hooks/daily-use#partial)。

模板不带 CI 配置：各团队用的平台不一样。最后一道关卡要你在自己的流水线里加上 `pnpm verify` 和 `pnpm test:repeat`，GitHub Actions 这样写：

```yaml
# .github/workflows/verify.yml
name: verify
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          # test:repeat 要和主分支比较，需要完整的提交历史
          fetch-depth: 0
      # pnpm 的版本读 package.json 的 packageManager
      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm verify
      # 和主分支相比改动影响到的测试，重复跑 10 遍
      - run: pnpm test:repeat origin/main
```

别的平台也是这几步：拉取完整的提交历史，装好 pnpm 和 `.nvmrc` 写的 Node，再运行最后三条命令。检查的内容都写在 `package.json` 的脚本里，不要写进流水线，本地和 CI 才不会跑出两种结果。

### 时过时不过的测试 {#repeat}

测试只跑一遍，时好时坏的会碰巧通过。`pnpm test:repeat` 把改动影响到的测试各跑 10 遍，有一遍失败就算失败：

```sh
pnpm test:repeat              # 还没提交的改动
pnpm test:repeat origin/main  # 和主分支相比的全部改动，CI 用这个
```

新写或改过测试，提交前跑一次。只在重复跑时失败的，常见原因有两种：点按钮之前没等数据加载完；用到了上一遍留下的状态，把准备工作挪进 `beforeEach`。

::: info 为什么不放进 `pnpm verify`
`verify` 每次改完代码都要跑，改到 `package.json` 这类文件时，全部测试都算受影响。见 [架构决策：改动过的测试重复跑](/design/decisions/repeat-tests)。
:::

::: info 为什么提交时只查增量
提交时的检查要在几秒内完成，大家才愿意每次都跑。所以 lint 和格式化只看这次暂存的文件，依赖检查、未使用代码检查和测试不在提交时跑，交给 `pnpm verify` 和 CI。详见 [Git hooks 工作原理](/design/git-hooks/how-it-works#incremental)。
:::

## 碰到报错怎么办 {#errors}

1. **先跑自动修复**：`pnpm lint:fix`，样式用 `pnpm lint:style --fix`。import 排序、没用到的 import、属性顺序这类问题会直接修好
2. **照着报错改**：每条报错都写了应该怎么改，或者给出了规则名，可以到 [参考](/reference/) 里查
3. **不要绕过检查**：不要用 `any`、`eslint-disable`、`.skip`、`--no-verify` 让检查不再报错。规则确实不合适时去改规则，见 [调整规则](./customize)

各个工具的报错怎么读、常见的报错怎么改：

| 报错来自                      | 看哪一页                                     |
| ----------------------------- | -------------------------------------------- |
| oxlint、ESLint                | [处理 ESLint 报错](./eslint/fixing)          |
| Stylelint                     | [处理 Stylelint 报错](./stylelint/fixing)    |
| 依赖检查                      | [处理依赖检查报错](./depcheck/fixing)        |
| Vite（`ConventionsError`）    | [处理 Vite 报错](./vite/fixing)              |
| 提交被拦下（`🥊` 开头的一行） | [Git hooks：日常使用](./git-hooks/daily-use) |

## 改完代码跑什么 {#after-change}

跑一次 `pnpm verify`。它只检查、不改文件，本地和 CI 跑出来的结果才一致。生成的项目里它是这样写的：

```json
{
  "scripts": {
    "verify": "pnpm -r --include-workspace-root typecheck && pnpm lint && pnpm lint:style && pnpm depcheck && pnpm knip && pnpm i18n && pnpm -r --include-workspace-root test && pnpm test:e2e"
  }
}
```

前一项失败，后面的就不跑了，修好再跑一次。

::: details monorepo 里用 Turborepo 组合
用 turbo 可以并行跑、命中缓存，并且一次看到所有问题：

```json
{
  "scripts": {
    "verify": "turbo run typecheck lint lint:style depcheck knip i18n test --continue --output-logs=errors-only"
  }
}
```

- `--continue`：一项失败不中断其他项
- `--output-logs=errors-only`：只输出失败任务的日志
- `knip` 要看所有包之间的引用，在根目录跑一次：根目录的 `package.json` 写 `"knip": "knip"`，`turbo.json` 加 `"//#knip": { "cache": false }`，原因见 [架构决策：Knip](/design/decisions/knip)

turbo 的任务配置可以用 [turbo-discover](./turbo) 检查。装了 `@ruleo/cli` 的话，`pnpm ruleo check` 查的是和 `verify` 同一批，结果统一成一种格式，还能只查这次改动影响到的包，见 [ruleo](/cli/usage)。
:::

## 下一步 {#next}

- [调整规则](./customize)：规则不适合项目时怎么改
- [编辑器设置](./editor)：让问题在写代码时就显示出来
