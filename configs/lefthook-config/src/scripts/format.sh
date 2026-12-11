#!/bin/sh
# 用 Prettier 格式化暂存文件（结果由 lefthook 的 stage_fixed 重新暂存）；Prettier 不认识的文件类型会跳过
# 用法：format.sh 文件...（lefthook 传入 {staged_files}）
# 没装 Prettier 时：项目没用它就跳过；声明了却没装就报错（见 tool.sh）
set -eu
. "$(dirname "$0")/tool.sh"

require_tool prettier .prettierrc* prettier.config.* || exit 0

# 跳过压缩产物（见 tool.sh 的 is_minified）
for f do
  shift
  is_minified "$f" || set -- "$@" "$f"
done
[ $# -eq 0 ] && exit 0
run_tool 'Prettier 无法格式化以下文件（多半是语法错误）：' node_modules/.bin/prettier --write --ignore-unknown "$@"
