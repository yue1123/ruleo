# @ruleo/cli

## 0.1.0-beta.1

### Patch Changes

- fc05e5c: `ruleo check` 逐包运行的脚本被信号杀死（比如内存不够）、输出里只有 shell 打印的一行 `Killed` 时，也写明是被哪个信号结束的、到哪里看原因
- 9837eb2: `ruleo deps` 不再漏掉现在的大版本里的新版本：最新的是大版本时两条都列（如 pinia 3.0.3 可以升到 3.0.4，也可以升到 4.1.1）。`--minor` 可以和依赖名一起写，只升这几个、不跨大版本
- @ruleo/templates@0.1.0-beta.1

## 0.1.0-beta.0

### Minor Changes

- 首次公开发布。还在 0.x 阶段，写法随时可能变
- 升级模板更省心：

  - 项目的模板有更新时，在终端里运行 ruleo 会提示，带上两个版本的对比链接；`ruleo upgrade-template --check` 立即查一次
  - `ruleo upgrade-template` 的冲突登记成 git 的合并冲突，没处理完提交不了；`--conflicts` 列出两边各是什么，方便交给 AI 处理
  - 模板的 `templates.json` 可以写 `starters`：起始代码项目改过以后不再参与合并
  - Git hooks 新增 `conflict-markers`：拦下带着冲突标记的提交

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @ruleo/templates@0.1.0-beta.0
