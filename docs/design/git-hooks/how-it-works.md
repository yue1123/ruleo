# 工作原理

只是日常使用的话读 [日常使用](/guide/git-hooks/daily-use) 就够了。想定制规则、或者想知道某个行为的原因时，再读这篇。

## 本地只查增量，完整检查交给 CI {#incremental}

本地 hooks 只检查这次提交的增量，完整的检查不在本地跑（原因见 [设计理念](./principles#incremental)）：

| 时机                  | 检查范围               | 目标                   |
| --------------------- | ---------------------- | ---------------------- |
| pre-commit            | 暂存的文件、受影响的包 | 几秒内拦下最常见的问题 |
| commit-msg            | 提交信息               | 格式统一、不啰嗦       |
| pre-push              | 要推送的提交记录       | 不带合并提交           |
| 远端 CI（不属于本包） | 整个仓库               | 完整检查               |

pre-commit 为了快，不查测试、depcheck 和没被这次改动波及的包，这些都留给 CI 流水线里的完整检查。`git push` 时也不跑它们，只看提交记录。

## 每个 hook 里有哪些规则

```mermaid
flowchart TB
  commit([git commit]) --> pre

  subgraph pre [pre-commit：只看暂存的文件，按顺序执行，失败就停]
    direction LR
    subgraph readonly [1 只读检查：几乎不花时间]
      direction TB
      conflict[conflict-markers] --> forbidden[forbidden-files] --> secrets[secrets] --> risky[risky-paths] --> lockfile[lockfile]
    end
    subgraph fix [2 修复并重新暂存]
      direction TB
      oxlint[oxlint] --> eslint[eslint] --> stylelint[stylelint] --> format[format]
    end
    subgraph types [3 类型检查：最慢]
      direction TB
      typecheck[typecheck<br/>只查受影响的包]
    end
    readonly --> fix --> types
  end

  pre --> msg

  subgraph msg [commit-msg]
    direction LR
    conventional[conventional-commits] --> body[commit-body] --> coauthor[commit-no-co-author]
  end
```

每条规则做什么，见 [规则参考](/reference/git-hooks/rules)。

## pre-commit 的执行顺序 {#order}

pre-commit 是串行的（`piped: true`），前面失败后面就不跑。顺序按三条原则排：

### 1. 便宜的放前面

`conflict-markers`、`forbidden-files`、`secrets` 这类只读检查几乎不花时间，先跑；最慢的 `typecheck` 放最后，前面有问题就不用等它。

### 2. 会改文件的串行执行，检查最终结果的放在它们之后

oxlint、ESLint、stylelint、Prettier 都会自动修复文件。它们不能并行：会同时改同一个文件。修复后的内容由 lefthook 的 `stage_fixed` 自动加回暂存区。`conflict-markers` 必须在它们之前：Prettier 会把 Markdown 里的 `>>>>>>>` 改成 `> > > > > > >`，之后就认不出来了。

`typecheck` 排在它们后面，检查的是修复和格式化之后真正要提交的内容。

### 3. 人工确认必须在修改之前

`risky-paths` 的人工确认绑定的是暂存区内容的 hash（见 [与 AI agent 协作](/guide/git-hooks/ai-agents#risky-paths)）。如果它排在 lint、format 后面，它们一改暂存区，确认就失效了，所以它排在会修改文件的规则之前。

::: tip 串行的代价
一次只能看到一类问题：修完 lint 错误，可能又冒出类型错误。会改文件的规则不能并行，最慢的类型检查又放在最后，只能这样取舍。
:::

## 只处理暂存的文件 {#staged-only}

改了 3 个文件就只检查这 3 个，不管仓库有多大。lefthook 把暂存的文件列表传给每条规则，规则用 `glob` 筛出自己关心的文件（ESLint 只看脚本，stylelint 只看样式）。

只暂存了文件的一部分时（`git add -p`），lefthook 会先把未暂存的部分暂时移走，hooks 结束后再放回来。所以自动修复不会把你没打算提交的改动带进提交。

<figure class="gh-fig">
<div class="gh-cols">
<div class="gh-term"><div class="gh-term-title">1 提交前</div><div class="gh-term-body gh-term-plain">工作区：改动 A + 改动 B<br>暂存区：改动 A</div></div>
<div class="gh-term"><div class="gh-term-title">2 hooks 运行中</div><div class="gh-term-body gh-term-plain">工作区：只有改动 A，B 被暂时移走<br>暂存区：修复后的 A</div></div>
<div class="gh-term"><div class="gh-term-title">3 hooks 结束</div><div class="gh-term-body gh-term-plain">工作区：修复后的 A + 改动 B<br>提交：修复后的 A</div></div>
</div>
<figcaption>同一个文件里，改动 A 已暂存，改动 B 没有暂存</figcaption>
</figure>

## 类型检查只查受影响的包 {#typecheck}

类型错误不能只看单个文件：改了一个导出的类型，可能破坏引用它的另一个包。但也不必每次都查整个仓库。`typecheck` 的做法是：

1. 从暂存区取出改动的文件，找到每个文件所在的包（往上第一个有 `package.json` 的目录）
2. 检查这些包，以及依赖这些包的包
3. 有 `turbo.json` 时走 `turbo run typecheck`，没变化的包直接命中缓存

以三个包为例：b 依赖 a，c 和它们无关。暂存的改动在 a 里时：

```mermaid
flowchart LR
  b[包 b<br/>依赖 a：检查] -->|依赖| a[包 a<br/>有暂存的改动：检查]
  c[包 c<br/>无关：跳过]
  class a,b ghHit
  class c ghSkip
```

几个细节：

- 删除文件也算改动，删掉一个被别的包引用的文件同样会破坏类型。lefthook 的文件列表不含删除的文件，所以这条规则自己从 git 取暂存的改动
- `tsconfig*.json`、`package.json` 也算改动，它们会改变类型检查的结果
- monorepo 根目录的文件不检查：根目录的 `typecheck` 一般会检查全部包，太慢。例外是根目录本身就是应用、`packages/` 下是它用的本地包（`create-ruleo` 生成的项目就是这样）：见 [typecheck 规则的细节](/reference/git-hooks/rules#typecheck)

### 为什么要求包里没有未暂存的改动 {#unstaged}

tsc 读的是磁盘上的文件，而不是暂存区。lefthook 只会暂时移走「部分暂存」的文件里未暂存的部分；其他文件的未暂存改动、未跟踪的新文件都还在磁盘上。这时检查结果不代表这次提交：

- 一个没暂存的修复可能让坏提交通过
- 一个没暂存的半成品可能让好提交被拦下

所以要检查的包里有这样的文件时，`typecheck` 直接报错并列出它们：

```
要检查的包里有未暂存的改动或未跟踪的文件，类型检查的结果不代表这次提交：
  apps/web/src/App.tsx
把它们 git add 进这次提交；或先 git stash push --keep-index --include-untracked 收起来，提交后 git stash pop
```

只看与类型有关的文件（`ts` / `tsx` / `mts` / `cts` / `vue` / `json`），改了 README 不受影响。已经在暂存区里的文件也不算：它们未暂存的部分要么已被 lefthook 移走，要么是前面的 lint、format 刚修复的，hook 结束后会重新暂存。

被拦下时怎么处理，见 [日常使用：只提交一部分改动](/guide/git-hooks/daily-use#partial)。

## commit-msg

三条规则依次检查提交信息：格式（`conventional-commits`）、正文长度（`commit-body`）、署名行（`commit-no-co-author`）。merge 和 rebase 产生的提交信息不检查格式和正文。详见 [规则参考](/reference/git-hooks/rules#commit-msg)。

## pre-push {#pre-push}

只有一条 `linear-history`：要推送的提交里有新的合并提交时拦下。git 把要推送的分支从标准输入交给 hook，每行是「本地 ref、本地提交、远端 ref、远端提交」，脚本据此算出这次新增了哪些提交，不用猜当前在哪个分支。哪些算新增见 [规则参考](/reference/git-hooks/rules#linear-history)。

## 共享配置是怎么组合的 {#compose}

你的项目里只有一行 `extends`，规则都在包里：

```mermaid
---
config:
  treeView:
    showIcons: true
    defaultIconPack: tabler
    filenameIcons:
      lefthook.yml: webhook
    extensionIcons:
      .yml: file-settings
      .ts: file-type-ts
      .sh: terminal-2
      .json: json
---
treeView-beta
项目根目录/
├── lefthook.yml ## extends 下面的入口，再加项目自己的配置
└── node_modules/@ruleo/lefthook-config/
    ├── lefthook.yml ## 入口：全局设置 + 按顺序引入规则
    └── src/
        ├── pre-commit/ ## 每条规则一个文件
        │   ├── conflict-markers.yml
        │   ├── forbidden-files.yml
        │   ├── secrets.yml
        │   ├── ……
        │   └── typecheck.yml
        ├── commit-msg/
        │   ├── conventional-commits.yml
        │   ├── commit-body.yml
        │   └── commit-no-co-author.yml
        └── scripts/ ## 有判定逻辑的规则调用这里的「规则名」.sh
```

- 入口 `lefthook.yml` 只放全局设置（`output`、`glob_matcher`、`piped`）和 `extends` 列表，列表的顺序就是执行顺序
- 规则文件按挂在哪个 hook 放在 `src/` 下的同名目录，文件名 = job 名 = tag
- 有判定逻辑的规则调用 `src/scripts/<规则名>.sh`，yml 只描述何时运行、对哪些文件、失败了怎么办

合并后，使用方自己写的 job 排在共享规则之前执行。

## 接着读

- 这些做法背后的原则和技术选型：[设计理念](./principles)
- 针对 AI agent 的人工确认机制：[与 AI agent 协作](/guide/git-hooks/ai-agents)
