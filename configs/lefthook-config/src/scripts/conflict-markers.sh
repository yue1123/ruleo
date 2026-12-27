#!/bin/sh
# 拦下带着冲突标记的提交：合并没处理完就 git add 了
# 用法：conflict-markers.sh 文件...（lefthook 传入 {staged_files}）
# git 自己只拦「没有 git add 的冲突文件」：git commit -a、git add -A 会当成已经处理好，标记就提交进去了
#
# 只看这次新增的行里行首的 <<<<<<< 和 >>>>>>>：
#   ======= 不算，Markdown 用它写标题；仓库里原来就有的（讲冲突的文档、测试样例）不会每次都报
# 不用 git diff --check：它把 ======= 也当成冲突标记
set -eu

[ $# -eq 0 ] && exit 0

# core.quotePath=false：路径含中文时按原样输出。-U0：不带上下文，@@ 行里就是新增内容的行号
found=$(
  git --literal-pathspecs -c core.quotePath=false diff --cached --no-color --no-ext-diff --no-prefix -U0 -- "$@" |
    awk '
      /^diff --git / { in_hunk = 0; next }
      !in_hunk && /^\+\+\+ / { file = substr($0, 5); sub(/\t$/, "", file); next }
      /^@@ / { in_hunk = 1; split($3, range, ","); line = substr(range[1], 2) + 0; next }
      in_hunk && /^\+/ {
        if ($0 ~ /^\+(<<<<<<<|>>>>>>>)( |\r?$)/) print file ":" line
        line++
      }
    '
)
[ -z "$found" ] && exit 0

# 第一行就带上文件名：VS Code 等 Git 客户端的弹窗只显示第一行
files=$(printf '%s\n' "$found" | sed 's/:[0-9]*$//' | sort -u | awk '{ text = text (NR > 1 ? "、" : "") $0 } END { print text }')
printf '还有没处理完的冲突：%s\n' "$files"
printf '%s\n' "$found" | sed 's/^/  /'
exit 1
