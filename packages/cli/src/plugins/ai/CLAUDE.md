# ai

会在使用者的机器上执行东西、改使用者的文件，下面几条有测试也照做。要一起改什么见 `docs/cli/development.md#builtin-plugins`。

- 会在使用者机器上执行的东西不能自己写进去：hook 和会自动执行的 skill 要使用者 `approve` 过这个版本，agent 里一律拒绝，自动同步不写新增、改过的 stdio MCP 服务。**放宽任何一条之前先和用户确认**
- 不要改 `launcherCommand` 返回的那句命令：它已经写进使用者的工具配置，一改 Codex 的使用者就要重新信任
- skill 里哪些内容算会自动执行，宁可多认：漏认就绕过了同意
- 账本里没有的同名文件和条目算别人的，内容相同也不认领、不删
- `config.json`、`state.json`、`approvals.json` 加字段时，旧文件要照样能读
- 被中断以后 git 的结果都不可信：写文件之前 `signal.throwIfAborted()`
- 团队仓库的地址可能带着 token：输出它的地方都经过 `redact`
- 工具的配置和账本用 `writeFileSafely` 写，临时文件、占锁这类才直接 `writeFile`
- 会写文件、会动团队仓库克隆的子命令用 `withLock` 包起来（`pull --dry-run` 也算）：漏了没有检查会提醒
- 按工具区分的路径、文件名、事件名只写在 `tools.ts` 的 `TOOLS`，别处只按它声明的格式分支；hook 的位置和事件改之前对一遍各工具的官方文档
- 测试里的假密钥、带密码的地址拼接着写：整个写出来过不了提交前的密钥检查，它的提示只说「改成读环境变量」
