# completion

- 会改使用者家目录里的启动文件（`~/.zshrc`、`~/.bashrc`、`~/.bash_profile`）：只在末尾加引用 `~/.ruleorc` 的两行，已经出现 `.ruleorc` 就不动，别的内容一个字都不改
- `~/.ruleorc` 和 `ruleo.fish` 整个由 ruleo 写，重新运行直接覆盖；使用者的配置不要往里放
- 补全脚本里不写命令列表：候选由内核的 `__complete` 现算（`src/core/command-line/complete.ts`），这里只管调用和把结果交给 shell
