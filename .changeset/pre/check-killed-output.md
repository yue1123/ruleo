---
'@ruleo/cli': patch
---

`ruleo check` 逐包运行的脚本被信号杀死（比如内存不够）、输出里只有 shell 打印的一行 `Killed` 时，也写明是被哪个信号结束的、到哪里看原因
