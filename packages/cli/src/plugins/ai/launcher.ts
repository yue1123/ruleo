/**
 * 自动同步的入口 `~/.ruleo/ai/auto-sync.sh`：各工具会话开始的 hook 运行它，它在后台起一次 `ruleo ai pull --background`。
 *
 * - 绝不拖慢、弄坏会话：马上返回，退出码总是 0，什么都不输出；找不到 ruleo、Node 时安静退出
 * - 后台进程由 Node 以独立会话启动（detached）：工具清理 hook 的进程组时不会连带杀掉它，
 *   也没有控制终端，git 和 ssh 要密码时不会写到使用者的终端上
 * - hook 里的命令是固定的一句，ruleo 升级、搬家都不用改它：Codex 按内容信任，一改就要重新信任。会变的都放在这个脚本和 `ruleo-path` 里
 *
 * 找 ruleo 的顺序：项目里装的（只在 workspace 范围，免得打开一个陌生的仓库就执行它的代码）→ PATH 里的 →
 * 打开自动同步、上次手动 pull 时用的那个。图形界面启动的工具常常没有完整的 PATH，靠最后一个。
 */

import path from 'node:path'
import { rm, mkdir, readFile } from 'node:fs/promises'

import type { Scope } from './tools.ts'
import type { Self } from '../../index.ts'

import { aiHome } from './state.ts'
import { logFile } from './sync-log.ts'
import { writeFileSafely } from './files.ts'

function launcherFile(): string {
  return path.join(aiHome(), 'auto-sync.sh')
}

function pathFile(): string {
  return path.join(aiHome(), 'ruleo-path')
}

/** 写进 hook 的命令：脚本不在了（手动删了 ~/.ruleo）也安静退出 */
export function launcherCommand(scope: Scope): string {
  return `sh "$HOME/.ruleo/ai/auto-sync.sh" ${scope} 2>/dev/null; exit 0`
}

const SCRIPT = `#!/bin/sh
# 由 ruleo ai auto-sync on 生成，不要手改。关掉自动同步：ruleo ai auto-sync off
scope=$1
exec 3<&0 >/dev/null 2>&1

background() {
  # 会话在哪个目录：工具从标准输入给出的 cwd，其次是它的环境变量。标准输入两秒没读完就不等了
  input=$(
    head -c 65536 <&3 &
    reader=$!
    (sleep 2; kill "$reader") >/dev/null 2>&1 &
    killer=$!
    wait "$reader"
    kill "$killer"
  )
  directory=$(printf '%s' "$input" | tr '\\n' ' ' | sed -n 's/.*"cwd"[[:space:]]*:[[:space:]]*"\\([^"\\\\]*\\)".*/\\1/p')
  for candidate in "$directory" "$CURSOR_PROJECT_DIR" "$CLAUDE_PROJECT_DIR" "$PWD"; do
    [ -n "$candidate" ] && [ -d "$candidate" ] && break
  done
  [ "$scope" = user ] && candidate=$HOME
  cd "$candidate" || return

  { read -r node; read -r script; } <"$HOME/.ruleo/ai/ruleo-path"
  # 记下的 Node 放在最后：图形界面里的 PATH 可能没有 Node
  [ -x "$node" ] && PATH="$PATH:\${node%/*}"
  export PATH

  ruleo=
  if [ "$scope" = workspace ]; then
    parent=$candidate
    while [ -n "$parent" ]; do
      [ -x "$parent/node_modules/.bin/ruleo" ] && ruleo="$parent/node_modules/.bin/ruleo" && break
      parent=\${parent%/*}
    done
  fi
  [ -n "$ruleo" ] || ruleo=$(command -v ruleo)
  if [ -n "$ruleo" ]; then
    set -- "$ruleo"
  elif [ -x "$node" ] && [ -f "$script" ]; then
    set -- "$node" "$script"
  else
    return
  fi
  node -e 'require("node:child_process").spawn(process.argv[1], process.argv.slice(2), { detached: true, stdio: "ignore" }).on("error", () => {}).unref()' \\
    "$@" ai pull --background --scope "$scope"
}

trap '' HUP
background 3<&3 &
exit 0
`

/** 放好入口和 ruleo 现在的位置；内容没变时不写 */
export async function writeLauncher({ node, script }: Self): Promise<void> {
  await mkdir(aiHome(), { recursive: true })
  await writeIfChanged(launcherFile(), SCRIPT)
  await writeIfChanged(pathFile(), `${node}\n${script}\n`)
}

/** 没有哪个工具开着了：入口和日志都不留 */
export async function removeLauncher(): Promise<void> {
  await rm(logFile(), { force: true })
  await rm(launcherFile(), { force: true })
  await rm(pathFile(), { force: true })
}

async function writeIfChanged(file: string, content: string): Promise<void> {
  let existing: string | undefined
  try {
    existing = await readFile(file, 'utf8')
  } catch {
    existing = undefined
  }
  if (existing !== content) await writeFileSafely(file, content)
}
