#!/bin/sh
# 用 ESLint 检查并自动修复暂存的脚本文件（修复结果由 lefthook 的 stage_fixed 重新暂存）
# 用法：eslint.sh 文件...（lefthook 传入匹配 glob 的 {staged_files}）
#
# - 与 oxlint 同时使用时，ESLint 应关闭 oxlint 已执行的规则（eslint-plugin-oxlint 或本仓库 @ruleo/eslint-config 的做法），否则同一问题报两次
# - 需要 ESLint 9+（flat config）。从仓库根目录运行，每个文件使用离它最近的 eslint.config.*：
#   ESLint 10 默认如此；ESLint 9 在 monorepo 里每个包各有配置时需要加 --flag v10_config_lookup_from_file
# - 往上找不到 eslint.config.* 的文件会让 ESLint 直接报错退出，先过滤掉
set -eu
. "$(dirname "$0")/tool.sh"

require_tool eslint eslint.config.* || exit 0

# 文件所在目录或任一上级目录（直到仓库根目录）有 eslint.config.*
# 用参数展开代替 dirname：每个文件的每一层目录都要走一遍，不必每次启动一个进程
has_config() {
  dir=$1
  while :; do
    case $dir in
      */*) dir=${dir%/*} ;;
      *) dir=. ;;
    esac
    for c in "$dir"/eslint.config.*; do
      [ -e "$c" ] && return 0
    done
    [ "$dir" = . ] && return 1
  done
}

# 只保留有配置、且不是压缩产物的文件（逐个取出原参数，符合的追加回去；文件名含空格也安全）
for f do
  shift
  if has_config "$f" && ! is_minified "$f"; then set -- "$@" "$f"; fi
done
if [ $# -eq 0 ]; then
  echo '暂存文件都是压缩产物，或不在任何 eslint.config.* 的范围内，跳过'
  exit 0
fi

run_tool 'ESLint 检查未通过（能自动修复的已修复），剩下的问题：' node_modules/.bin/eslint --fix --max-warnings=0 \
  --no-warn-ignored --cache --cache-location node_modules/.cache/eslint-lefthook/ "$@"
