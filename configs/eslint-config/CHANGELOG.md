# @ruleo/eslint-config

## 0.1.0-beta.1

### Minor Changes

- bf01f15: 默认读取 `.gitignore`，git 忽略的文件 ESLint 也不再检查，不用在 `ignores` 里再写一遍；monorepo 里的子包也会读仓库根目录的那份。想继续检查其中的某个目录，在 `ignores` 里用 `!` 放行，如 `ignores: ['!src/generated']`。ESLint 需要 10.4 及以上

### Patch Changes

- 75c7970: 默认忽略放 worktree 的 `.claude/worktrees/` 和 `.worktrees/`：在主目录运行 `eslint .` 时，不再把其他分支的代码也检查一遍。在 worktree 里运行不受影响

## 0.1.0-beta.0

### Minor Changes

- 首次公开发布。还在 0.x 阶段，写法随时可能变
