---
'@ruleo/eslint-config': minor
---

默认读取 `.gitignore`，git 忽略的文件 ESLint 也不再检查，不用在 `ignores` 里再写一遍；monorepo 里的子包也会读仓库根目录的那份。想继续检查其中的某个目录，在 `ignores` 里用 `!` 放行，如 `ignores: ['!src/generated']`。ESLint 需要 10.4 及以上
