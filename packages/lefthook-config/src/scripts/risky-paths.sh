#!/bin/sh
# 改动了关键配置（lint、tsconfig、hooks 等）的提交，供人工确认。
#
#   risky-paths.sh check 文件...   由 pre-commit/risky-paths.yml（及使用方自己的 job）调用：
#                                  文件已经被 lefthook 的 glob 筛过，传进来的每个都是关键路径
#   risky-paths.sh approve         人工确认当前暂存区（agent 不应运行）
#
# 行为：人提交时只打印提示、不阻断；agent 提交时阻断（判断方法见 is_agent），
# 直到人运行 approve。确认绑定暂存区内容的 hash，暂存区再有任何变化就要重新确认；
# 一次确认对所有调用本脚本的 job 都有效。
set -eu

mode=${1:-check}
[ $# -gt 0 ] && shift

# 是否由 AI agent 提交：
#   LEFTHOOK_AGENT 手动指定（1 = agent，0 = 人；例如在 Claude Code 里用 ! 前缀亲自提交时设为 0）
#   否则看 agent 工具自动设置的环境变量：AI_AGENT、CLAUDECODE（Claude Code 会设置）
is_agent() {
  case ${LEFTHOOK_AGENT:-} in
    0) return 1 ;;
    '') [ -n "${AI_AGENT:-}${CLAUDECODE:-}" ] ;;
    *) return 0 ;;
  esac
}

approval_file=$(git rev-parse --git-path risky-paths-approved)
# 被拦下的关键路径文件：第一行是暂存区 hash，其余每行一个文件；approve 时单独列出，人知道该先看哪几处
pending_file=$(git rev-parse --git-path risky-paths-pending)
staged_hash=$(git diff --cached --no-color --no-ext-diff | git hash-object --stdin)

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
    [ $# -eq 0 ] && exit 0
    if ! is_agent; then
      printf '提示：本次更改了以下关键配置，提交前请确认是有意为之：%s\n' "$(summary "$@")"
      list_files "$@"
      exit 0
    fi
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
