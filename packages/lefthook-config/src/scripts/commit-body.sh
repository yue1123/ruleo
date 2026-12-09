#!/bin/sh
# 限制提交信息的正文，避免写成一大段：
#   - 有正文时，标题和正文之间空一行（否则 git log --oneline 等会把前几行当成一个长标题）
#   - 正文只能是列表：每个非空行都以「- 」或「* 」开头，不能有大段说明
#   - 最多 MAX_ITEMS 条
#   - 例外：署名类的 trailer 行（git commit -s 加的 Signed-off-by；Co-authored-by 由 commit-no-co-author 负责，这里不重复报），
#     Conventional Commits 的 BREAKING CHANGE footer（BREAKING CHANGE: / BREAKING-CHANGE: 开头，只认大写，与规范一致）。不算列表的条数
#   - git commit --fixup / --squash 生成的提交：去掉 git 照抄的标题，剩下的（amend! 的新信息、squash! 附加的说明）按一条提交信息检查
#     （见 commit-message.sh 的 autosquash_rest）
# 「简单改动只写标题」「每条一句话」需要判断，脚本查不了，写在 commit-msg/commit-body.yml 的 fail_text 里
# 用法：commit-body.sh <提交信息文件>（lefthook 传入 {1}）
set -eu
. "$(dirname "$0")/commit-message.sh"

MAX_ITEMS=5

# 去掉开头的空行（git 也会去掉）
message=$(commit_message "$1" | sed '/[^[:space:]]/,$!d')
case $message in
  'fixup! '* | 'squash! '* | 'amend! '*) message=$(autosquash_rest "$message") ;;
esac

second_line=$(printf '%s\n' "$message" | sed -n '2p')
if printf '%s\n' "$second_line" | grep -q '[^[:space:]]'; then
  printf '提交信息的标题和正文之间要空一行，第二行是：%s\n' "$second_line"
  exit 1
fi

body=$(printf '%s\n' "$message" | sed '1,2d' | grep '[^[:space:]]' | grep -viE '^(Signed-off-by|Co-authored-by): ' | grep -vE '^BREAKING[ -]CHANGE: ' || true)
[ -z "$body" ] && exit 0

not_items=$(printf '%s\n' "$body" | grep -vE '^[-*] [^[:space:]]' || true)
if [ -n "$not_items" ]; then
  echo '提交信息的正文只能是「- 」开头的列表，这些行不是：'
  printf '%s\n' "$not_items" | head -n 5 | sed 's/^/  /'
  exit 1
fi

count=$(printf '%s\n' "$body" | grep -c . || true)
if [ "$count" -gt "$MAX_ITEMS" ]; then
  echo "提交信息的正文最多 ${MAX_ITEMS} 条，现在有 ${count} 条"
  exit 1
fi
