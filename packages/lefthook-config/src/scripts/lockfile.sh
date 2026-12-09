#!/bin/sh
# 改了 package.json 时，确认 pnpm-lock.yaml 已同步更新，并且更新已经暂存（不修改任何文件）
# 用法：lockfile.sh（由 pre-commit/lockfile.yml 在暂存了 package.json 时调用）
#   1. pnpm-lock.yaml 有未暂存的改动（或从没 git add 过）时报错：pnpm install 读的是磁盘上的 lockfile，
#      磁盘上的已经更新、暂存区里的还是旧的时，下一步照样通过，提交进去的却是旧的 lockfile。
#      部分暂存时 lefthook 已暂时移走未暂存的部分，磁盘上就是暂存区的内容，不会误报
#   2. pnpm install --frozen-lockfile：lockfile 与 package.json 不一致时报错
set -eu
. "$(dirname "$0")/tool.sh"

lockfile=pnpm-lock.yaml
unstaged=$(git diff --name-only -- "$lockfile")
untracked=$(git ls-files --others --exclude-standard -- "$lockfile")
if [ -n "${unstaged}${untracked}" ]; then
  echo "${lockfile} 有未暂存的改动，提交进去的是旧版本：git add ${lockfile} 后再提交"
  exit 1
fi

run_tool "${lockfile} 与 package.json 不一致：运行 pnpm install 后 git add ${lockfile}" \
  pnpm install --frozen-lockfile --ignore-scripts
