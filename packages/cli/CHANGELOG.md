# @ruleo/cli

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
