#!/bin/sh
# 提交信息第一行符合 Conventional Commits：type(scope)!: 描述
# 例外：git commit --fixup / --squash 生成的提交（见 commit-message.sh 的 autosquash_rest）
#   fixup! / squash!：标题是 git 照抄的目标提交标题，不检查
#   amend!：正文是替换目标提交的新信息，检查它的标题
# 例外：git revert 生成的提交（见 commit-message.sh 的 is_revert）：标题是 git 写的 Revert "<目标提交的标题>"，不检查
# 用法：conventional-commits.sh <提交信息文件>（lefthook 传入 {1}）
set -eu
. "$(dirname "$0")/commit-message.sh"

if is_merge_or_rebase; then exit 0; fi

types='feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert'
message=$(commit_message "$1")
if is_revert "$message"; then exit 0; fi
case $message in
  'fixup! '* | 'squash! '*) exit 0 ;;
  'amend! '*) message=$(autosquash_rest "$message") ;;
esac
subject=$(printf '%s\n' "$message" | sed -n 1p)

printf '%s\n' "$subject" | grep -qE "^($types)(\([^)]+\))?!?: .+" && exit 0
printf '提交信息第一行不符合 Conventional Commits：%s\n可用的 type：%s\n' "$subject" "$(echo "$types" | sed 's/|/, /g')"
exit 1
