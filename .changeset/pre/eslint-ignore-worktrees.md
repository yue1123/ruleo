---
'@ruleo/eslint-config': patch
---

默认忽略放 worktree 的 `.claude/worktrees/` 和 `.worktrees/`：在主目录运行 `eslint .` 时，不再把其他分支的代码也检查一遍。在 worktree 里运行不受影响
