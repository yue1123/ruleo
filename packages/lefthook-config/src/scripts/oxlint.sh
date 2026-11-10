#!/bin/sh
# 用 oxlint 检查并自动修复暂存的脚本文件（修复结果由 lefthook 的 stage_fixed 重新暂存）
# 用法：oxlint.sh 文件...（lefthook 传入匹配 glob 的 {staged_files}）
# 没装 oxlint 时：项目没用它就跳过；声明了却没装就报错（见 tool.sh）
set -eu
. "$(dirname "$0")/tool.sh"

require_tool oxlint .oxlintrc.json oxlint.config.* || exit 0

# 跳过压缩产物（见 tool.sh 的 is_minified）
for f do
  shift
  is_minified "$f" || set -- "$@" "$f"
done
[ $# -eq 0 ] && exit 0
run_tool 'oxlint 检查未通过（能自动修复的已修复），剩下的问题：' node_modules/.bin/oxlint --fix --deny-warnings "$@"
