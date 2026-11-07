#!/bin/sh
# 禁止测试中残留 describe.only / it.only / test.only（含 test.describe.only），会让其他测试被静默跳过
# 用法：no-only-tests.sh 文件...（lefthook 传入匹配 glob 的 {staged_files}）
set -eu

status=0
found=$(grep -nHE '(^|[^A-Za-z0-9_$])(describe|it|test)\.only\(' "$@" 2>&1) || status=$?

case $status in
  0) # 找到了
    echo '测试里残留了 .only，会让其他测试被跳过：'
    printf '%s\n' "$found"
    exit 1
    ;;
  1) exit 0 ;; # 没找到
  *) # grep 出错（如文件不存在），不要当成通过
    printf '%s\n' "$found"
    exit 2
    ;;
esac
