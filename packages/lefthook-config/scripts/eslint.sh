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

require_tool eslint eslint.config.js eslint.config.mjs eslint.config.cjs eslint.config.ts eslint.config.mts eslint.config.cts || exit 0

# 文件所在目录或任一上级目录（直到仓库根目录）有 eslint.config.*
has_config() {
  dir=$(dirname "$1")
  while :; do
    for c in "$dir"/eslint.config.*; do
      [ -e "$c" ] && return 0
    done
    [ "$dir" = . ] && return 1
    dir=$(dirname "$dir")
  done
}

# 只保留有配置的文件（逐个取出原参数，有配置的追加回去；文件名含空格也安全）
for f do
  shift
  if has_config "$f"; then set -- "$@" "$f"; fi
done
if [ $# -eq 0 ]; then
  echo '暂存文件都不在任何 eslint.config.* 的范围内，跳过'
  exit 0
fi

run_tool 'ESLint 检查未通过（能自动修复的已修复），剩下的问题：' node_modules/.bin/eslint --fix --max-warnings=0 \
  --no-warn-ignored --cache --cache-location node_modules/.cache/eslint-lefthook/ "$@"
