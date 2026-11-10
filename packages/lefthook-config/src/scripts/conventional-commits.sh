#!/bin/sh
# 提交信息第一行符合 Conventional Commits：type(scope)!: 描述
# 用法：conventional-commits.sh <提交信息文件>（lefthook 传入 {1}）
set -eu
. "$(dirname "$0")/commit-message.sh"

types='feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert'
subject=$(commit_message "$1" | grep -m 1 . || true)

printf '%s\n' "$subject" | grep -qE "^($types)(\([^)]+\))?!?: .+" && exit 0
printf '提交信息第一行不符合 Conventional Commits：%s\n可用的 type：%s\n' "$subject" "$(echo "$types" | sed 's/|/, /g')"
exit 1
