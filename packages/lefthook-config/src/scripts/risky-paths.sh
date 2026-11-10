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
staged_hash=$(git diff --cached --no-color --no-ext-diff | git hash-object --stdin)

case $mode in
  approve)
    if git diff --cached --quiet; then
      echo '暂存区没有改动'
      exit 0
    fi
    git diff --cached --stat
    echo "$staged_hash" > "$approval_file"
    echo '已确认以上暂存的改动；暂存区再有变化需要重新确认'
    ;;
  check)
    [ $# -eq 0 ] && exit 0
    list=$(printf '  %s\n' "$@")
    if ! is_agent; then
      printf '提示：以下关键配置有改动，提交前请确认是有意为之：\n%s\n' "$list"
      exit 0
    fi
    if [ -f "$approval_file" ] && [ "$(cat "$approval_file")" = "$staged_hash" ]; then
      exit 0
    fi
    printf '以下关键配置有改动，需要人工确认：\n%s\n' "$list"
    exit 1
    ;;
  *)
    echo "未知模式：${mode}（可用：check、approve）" >&2
    exit 2
    ;;
esac
