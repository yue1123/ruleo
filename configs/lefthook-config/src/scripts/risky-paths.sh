#!/bin/sh
# 改动了关键配置（lint、tsconfig、hooks 等）的提交，供人工确认。
#
#   risky-paths.sh check 文件...   由 pre-commit/risky-paths.yml（及使用方自己的 job）调用：
#                                  文件已经被 lefthook 的 glob 筛过，传进来的每个都是关键路径
#   risky-paths.sh approve         人工确认当前暂存区（agent 不应运行）
#
# 仓库的第一次提交整体放行（见 is_first_commit）；
# 之后新增的文件里有两类不算关键改动（见 is_exempt）：测试快照、新包里的工具配置
# 行为：人提交时只打印提示、不阻断；agent 提交时阻断（判断方法见 is_agent），
# 直到人运行 approve。确认绑定暂存区内容的 hash，暂存区再有任何变化就要重新确认；
# 一次确认对所有调用本脚本的 job 都有效。
set -eu

mode=${1:-check}
[ $# -gt 0 ] && shift

# 是否由 AI agent 提交：
#   LEFTHOOK_AGENT 手动指定（1 = agent，0 = 人；例如在 Claude Code 里用 ! 前缀亲自提交时设为 0）
#   否则看 agent 工具运行命令时自动设置的环境变量，有一个就算：
#     AI_AGENT           几个工具共同的约定：Claude Code、VS Code 里的 agent
#     CLAUDECODE         Claude Code
#     CURSOR_AGENT       Cursor 的编辑器和 CLI
#     CODEX_CI           Codex
#     COPILOT_CLI        Copilot CLI
#     COPILOT_AGENT      VS Code 里的 Copilot
#     ANTIGRAVITY_AGENT  Antigravity
#   只收「人在同一个编辑器的终端里自己敲命令时没有」的；每个的来源、查过不能用的见 docs/guide/git-hooks/ai-agents.md#detect。
#   @ruleo/cli 用同一份清单（packages/cli/src/core/io.ts 的 AGENT_VARIABLES），两边要一起改，由它的测试对照
is_agent() {
  case ${LEFTHOOK_AGENT:-} in
    0) return 1 ;;
    '')
      [ -n "${AI_AGENT:-}${CLAUDECODE:-}${CURSOR_AGENT:-}${CODEX_CI:-}${COPILOT_CLI:-}${COPILOT_AGENT:-}${ANTIGRAVITY_AGENT:-}" ]
      ;;
    *) return 0 ;;
  esac
}

# 仓库还没有任何提交（git init 后的第一次提交）
# 不能只看有没有 HEAD：git checkout --orphan 出来的分支也没有 HEAD，暂存区却带着原来的全部文件
is_first_commit() {
  [ -z "$(git rev-list -n 1 --all)" ]
}

# 文件是这次提交新增的（已有文件改名、移动过来的不算）
# 不能只对这一个文件 diff：pathspec 不含原路径时 git 认不出改名，会当成新增
is_added() {
  if [ -z "${added_files+set}" ]; then
    # 没有 HEAD（只会是 orphan 分支，首次提交在前面已经整体放行）时 diff 以空树为基准，暂存区的文件全算新增，
    # 所以一个都不算
    if git rev-parse -q --verify HEAD >/dev/null; then
      # 只算一次；core.quotePath=false：路径含中文时按原样输出，和 lefthook 传进来的文件名一致
      added_files=$(git -c core.quotePath=false diff --cached --name-only -M --diff-filter=A)
    else
      added_files=''
    fi
  fi
  [ -n "$added_files" ] && printf '%s\n' "$added_files" | grep -qxF -- "$1"
}

# 离文件最近的 package.json（以暂存区为准）也是这次新增的，即文件属于一个新包
in_new_package() {
  dir=$1
  while :; do
    case $dir in
      */*) dir=${dir%/*} ;;
      *) dir='' ;;
    esac
    manifest=${dir:+${dir}/}package.json
    if [ -n "$(git --literal-pathspecs ls-files -- "$manifest")" ]; then
      is_added "$manifest"
      return
    fi
    [ -z "$dir" ] && return 1
  done
}

# 不算关键改动的新增文件：
#   新的测试快照：新增快照就是新增断言，放宽测试要改已有的快照
#   新包里的工具配置（tsconfig、lint、格式化、依赖检查）：整个包都是新的，是脚手架而不是放宽已有的检查
# 其余照旧：ignore 文件、lefthook、agent 设置不管是否新增都要确认；
# 已有的包里新增配置也要确认（子目录的配置会覆盖上层，可以借此关掉那块目录的检查）
is_exempt() {
  is_added "$1" || return 1
  case /$1 in
    */__snapshots__/*) return 0 ;;
  esac
  case ${1##*/} in
    tsconfig*.json | eslint.config.* | .oxlintrc.json | oxlint.config.* | .stylelintrc* | stylelint.config.* | .prettierrc* | prettier.config.* | .dependency-cruiser.*)
      in_new_package "$1"
      ;;
    *) return 1 ;;
  esac
}

# 确认文件、被拦下的关键路径文件（第一行是暂存区 hash，其余每行一个文件；approve 时单独列出，人知道该先看哪几处）、
# 暂存区的 hash。只在真要用时才算：hash 要渲染整个暂存区的 diff，人提交、全部放行时用不到
load_state() {
  approval_file=$(git rev-parse --git-path risky-paths-approved)
  pending_file=$(git rev-parse --git-path risky-paths-pending)
  staged_hash=$(git diff --cached --no-color --no-ext-diff | git hash-object --stdin)
}

# 每个文件一行，带暂存改动的增删行数：「  path（+3 -1）」
list_files() {
  for file in "$@"; do
    counts=$(git diff --cached --numstat -- "$file" | awk '{ printf "+%s -%s", $1, $2; exit }')
    printf '  %s%s\n' "$file" "${counts:+（${counts}）}"
  done
}

# 放在报错第一行的简短清单：最多 3 个文件名，多出的写「等 N 个文件」
summary() {
  shown=0 text=''
  for file in "$@"; do
    [ $shown -eq 3 ] && break
    text="${text:+${text}、}$file"
    shown=$((shown + 1))
  done
  [ $# -gt 3 ] && text="$text 等 $# 个文件"
  printf '%s' "$text"
}

# 记下这次被拦下的文件（多个 job 调用时累加；暂存区变了就重新记）
record_pending() {
  if [ ! -f "$pending_file" ] || [ "$(head -n 1 "$pending_file")" != "$staged_hash" ]; then
    echo "$staged_hash" > "$pending_file"
  fi
  for file in "$@"; do
    tail -n +2 "$pending_file" | grep -qxF -- "$file" || echo "$file" >> "$pending_file"
  done
}

case $mode in
  approve)
    if git diff --cached --quiet; then
      echo '暂存区没有改动'
      exit 0
    fi
    load_state
    if [ -f "$pending_file" ] && [ "$(head -n 1 "$pending_file")" = "$staged_hash" ]; then
      # 逐行读入位置参数（文件名可能含空格）
      set --
      while IFS= read -r file; do if [ -n "$file" ]; then set -- "$@" "$file"; fi; done <<EOF_PENDING
$(tail -n +2 "$pending_file")
EOF_PENDING
      printf '本次更改了以下关键配置（请重点查看）：\n'
      list_files "$@"
      printf '\n暂存区的全部改动：\n'
    fi
    # 不用分页器：在终端里运行时 git 会停在 (END) 等按键，确认要等退出分页器才写入
    git --no-pager diff --cached --stat
    echo "$staged_hash" > "$approval_file"
    rm -f "$pending_file"
    echo '已确认以上暂存的改动；暂存区再有变化需要重新确认'
    ;;
  check)
    # 首次提交整体放行：没有已有的检查可以放宽，整个仓库都是新的（如脚手架生成的项目），人提交时也不提示
    is_first_commit && exit 0
    for file in "$@"; do
      shift
      is_exempt "$file" || set -- "$@" "$file"
    done
    [ $# -eq 0 ] && exit 0
    if ! is_agent; then
      printf '提示：本次更改了以下关键配置，提交前请确认是有意为之：%s\n' "$(summary "$@")"
      list_files "$@"
      exit 0
    fi
    load_state
    if [ -f "$approval_file" ] && [ "$(cat "$approval_file")" = "$staged_hash" ]; then
      exit 0
    fi
    record_pending "$@"
    # 第一行就带上文件名：VS Code 等 Git 客户端的弹窗只显示第一行
    printf '本次更改了以下关键配置，需要人工确认：%s\n' "$(summary "$@")"
    list_files "$@"
    exit 1
    ;;
  *)
    echo "未知模式：${mode}（可用：check、approve）" >&2
    exit 2
    ;;
esac
