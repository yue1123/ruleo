#!/bin/sh
# 禁止提交环境变量文件（.env、.env.production 等，.env.example 除外）和构建产物（dist/）
# 用法：forbidden-files.sh 文件...（lefthook 传入 {staged_files}）
set -eu

bad=$(printf '%s\n' "$@" |
  grep -E '(^|/)(\.env(\..+)?|dist/.+)$' |
  grep -vE '(^|/)\.env\.example$' || true)

[ -z "$bad" ] && exit 0
echo "不要提交环境变量文件或构建产物：$(printf '%s\n' "$bad" | paste -sd ' ' -)"
exit 1
