#!/bin/sh
# 提交信息不加 Co-Authored-By 等署名行（AI 工具默认会加）
# 用法：commit-no-co-author.sh <提交信息文件>（lefthook 传入 {1}）
set -eu
. "$(dirname "$0")/commit-message.sh"

found=$(commit_message "$1" | grep -i '^Co-Authored-By:' || true)

[ -z "$found" ] && exit 0
echo "提交信息里不要加署名行：$(printf '%s\n' "$found" | head -n 1)"
exit 1
