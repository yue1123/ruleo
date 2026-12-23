#!/bin/sh
# 限制提交信息的正文，避免写成一大段：
#   - 有正文时，标题和正文之间空一行（否则 git log --oneline 等会把前几行当成一个长标题）
#   - 正文只能是列表：每个非空行都以「- 」或「* 」开头，不能有大段说明
#   - 最多 MAX_ITEMS 条
#   - 例外：署名类的 trailer 行（git commit -s 加的 Signed-off-by；Co-authored-by 由 commit-no-co-author 负责，这里不重复报），
#     Conventional Commits 的 BREAKING CHANGE footer（BREAKING CHANGE: / BREAKING-CHANGE: 开头，只认大写，与规范一致）。不算列表的条数
#   - git commit --fixup / --squash 生成的提交：去掉 git 照抄的标题，剩下的（amend! 的新信息、squash! 附加的说明）按一条提交信息检查
#     （见 commit-message.sh 的 autosquash_rest）
#   - git revert 生成的提交（见 commit-message.sh 的 is_revert）：git 写的「This reverts commit <哈希>.」不算正文
#     （还原 merge 提交时是两行，第二行是「changes made to <哈希>.」），另加的说明照样按列表检查
# 「简单改动只写标题」「每条一句话」需要判断，脚本查不了，写在 commit-msg/commit-body.yml 的 fail_text 里
# 用法：commit-body.sh <提交信息文件>（lefthook 传入 {1}）
set -eu
. "$(dirname "$0")/commit-message.sh"

if is_merge_or_rebase; then exit 0; fi

MAX_ITEMS=5

message=$(commit_message "$1")
if is_autosquash "$message"; then message=$(autosquash_rest "$message"); fi

second_line=$(printf '%s\n' "$message" | sed -n '2p')
if printf '%s\n' "$second_line" | grep -q '[^[:space:]]'; then
  printf '提交信息的标题和正文之间要空一行，第二行是：%s\n' "$second_line"
  exit 1
fi

body=$(printf '%s\n' "$message" | sed '1,2d' | grep '[^[:space:]]' | grep -viE '^(Signed-off-by|Co-authored-by): ' | grep -vE '^BREAKING[ -]CHANGE: ' || true)
if is_revert "$message"; then
  body=$(printf '%s\n' "$body" | without_revert_lines)
fi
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
