#!/bin/sh
# 找出暂存区里"可能在绕过检查"的改动，供人工确认。
#
#   risky-changes.sh check [文件...]   由 rules/risky-changes.yml 调用：检查改动的内容
#   risky-changes.sh paths 文件...     由 rules/risky-paths.yml（及使用方自己的 job）调用：
#                                      文件已经被 lefthook 的 glob 筛过，传进来的每个都是关键路径
#   risky-changes.sh approve           人工确认当前暂存区（agent 不应运行）
#
# check 的判定：
#   1. 新增行里有抑制检查的写法：eslint/oxlint-disable、@ts-ignore 等、覆盖率 ignore、测试 .skip/.todo/xit
#   2. 删除了测试文件（lefthook 的文件列表不含已删除的文件，所以这一项直接查 git）
#
# 行为：人提交时只打印提示、不阻断；agent 提交时阻断（判断方法见 is_agent），
# 直到人运行 approve。确认绑定暂存区内容的 hash，暂存区再有任何变化就要重新确认；
# 一次确认对 check 和所有 paths job 都有效。
set -eu

mode=${1:-check}
[ $# -gt 0 ] && shift

CONTENT_RE='(eslint|oxlint)-disable|@ts-(ignore|expect-error|nocheck)|(c8|istanbul|v8) ignore|(^|[^A-Za-z0-9_$])(describe|it|test)\.(skip|todo)\(|(^|[^A-Za-z0-9_$.])x(describe|it|test)\('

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

approval_file=$(git rev-parse --git-path risky-changes-approved)
staged_hash=$(git diff --cached --no-color --no-ext-diff | git hash-object --stdin)

# 内容检查的风险清单；参数为要检查内容的文件（为空则检查所有暂存文件）
content_report() {
  # 1. 新增行（-U0 只输出改动行；按 hunk 头计算新文件中的行号）
  git diff --cached --no-color --no-ext-diff -U0 -- "$@" |
    RE="$CONTENT_RE" awk '
      /^\+\+\+ / { file = substr($0, 7); next }
      /^@@/ { split($3, a, ","); n = substr(a[1], 2) + 0; next }
      /^\+/ {
        line = substr($0, 2)
        if (line ~ ENVIRON["RE"]) {
          sub(/^[ \t]+/, "", line)
          if (length(line) > 100) line = substr(line, 1, 100) "…"
          printf "  %s:%d  %s\n", file, n, line
        }
        n++
      }'
  # 2. 删除的测试文件
  git diff --cached --name-only --diff-filter=D |
    grep -E '\.(test|spec)\.[cm]?[jt]sx?$' | sed 's/^/  /; s/$/  （删除了测试文件）/' || true
}

# 按提交者处理风险清单：人只提示；agent 未经确认就阻断
decide() {
  list=$1
  [ -z "$list" ] && exit 0
  if ! is_agent; then
    printf '提示：以下改动可能在绕过检查，提交前请确认是有意为之：\n%s\n' "$list"
    exit 0
  fi
  if [ -f "$approval_file" ] && [ "$(cat "$approval_file")" = "$staged_hash" ]; then
    exit 0
  fi
  printf '以下改动可能在绕过检查，需要人工确认：\n%s\n' "$list"
  exit 1
}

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
    decide "$(content_report "$@")"
    ;;
  paths)
    decide "$(printf '%s\n' "$@" | grep . | sed 's/^/  /; s/$/  （关键路径）/' || true)"
    ;;
  *)
    echo "未知模式：${mode}（可用：check、paths、approve）" >&2
    exit 2
    ;;
esac
