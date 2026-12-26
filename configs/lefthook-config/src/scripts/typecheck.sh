#!/bin/sh
# 类型检查：只检查暂存改动所在的包，以及依赖这些包的包（改了类型可能破坏依赖方）
# 用法：typecheck.sh [文件...]
#   lefthook 不传参数：从 git 取暂存区里的改动，包括删除的文件（lefthook 的 {staged_files} 不含删除的文件，
#   删掉一个被别的包引用的文件同样会破坏类型）。传了参数时只看这些文件（测试用）
#   与类型有关的文件：ts / tsx / mts / cts / vue，以及 json（tsconfig、package.json、被 import 的 json）
#
# 文件所在的包 = 往上找到的第一个有 package.json 的目录。按顺序选第一个适用的方式：
#   1. monorepo 且有 turbo.json：turbo run typecheck --filter=...{./包目录}（命中 Turborepo 缓存时几乎不花时间）
#   2. pnpm monorepo（pnpm-workspace.yaml 声明了子包）：pnpm -r --if-present --filter ...{./包目录} run typecheck
#   3. 单包项目：npm run typecheck
# - pnpm-workspace.yaml 也是 pnpm 10 放设置的地方（pnpm approve-builds 会在单包项目里生成它）：
#   没有 packages 字段、或它是空数组时 pnpm 只认根目录，按单包项目检查
# - 没有任何包提供 typecheck 脚本时跳过；包里没有 typecheck 脚本的由 turbo / pnpm 自己跳过
# - monorepo 根目录（不属于任何子包）的文件不检查：根目录的 typecheck 一般是检查全部包，太慢。
#   例外：根目录本身就是一个包（应用放在根目录、packages/ 下是它用的本地包）。有 turbo.json 时看里面有没有声明 //#typecheck，
#   没有 turbo 的 pnpm monorepo 看根目录 package.json 的 dependencies 有没有用 workspace: 依赖子包。
#   这时根目录的文件按根目录这个包检查，子包改动时根目录也作为依赖方检查
# - 有 turbo.json 却没装 turbo 时报错（见 tool.sh）
# - tsc 读的是磁盘上的文件。lefthook 只会暂时移走「部分暂存」的文件里未暂存的部分，其他文件的未暂存改动、
#   未跟踪的文件都还在，结果就不代表这次提交。所以要检查的包里有这样的文件时直接报错，让提交者先处理
set -eu
. "$(dirname "$0")/tool.sh"

# 本脚本里未加引号的展开都按行拆分、不做通配符展开（文件名含空格也安全）
IFS='
'
set -f

header='类型检查未通过，按下面的报错修改：'

# 与类型有关的文件（每行一个）
type_files() {
  grep -E '\.(ts|tsx|mts|cts|vue|json)$' || true
}

# --no-renames：重命名拆成「删除旧路径 + 新增新路径」，两边的包都要检查
# core.quotePath=false：否则含中文等非 ASCII 字符的路径会被转义并加上引号输出，扩展名后面多了引号，被当成与类型无关的文件
staged=$(git -c core.quotePath=false diff --cached --name-only --no-renames)
if [ $# -eq 0 ]; then
  set -- $(printf '%s\n' "$staged" | type_files)
  [ $# -eq 0 ] && exit 0
fi

# 不在这次提交中的改动（只看与类型有关的）：未暂存的改动、未跟踪的文件，去掉本身就在暂存区里的文件：
# 它们的未暂存部分要么已被 lefthook 暂时移走，要么是前面 oxlint / eslint / format 刚修复的（lefthook 在整个 hook 结束后才重新暂存）
# 第一次用到时才查（要扫描整个工作区找未跟踪的文件），跳过类型检查时不查
dirty_loaded=false
load_dirty() {
  [ "$dirty_loaded" = true ] && return 0
  dirty=$(uncommitted_files | type_files | grep -vxF "$staged" || true)
  dirty_loaded=true
}

# require_clean [目录...]：这些目录（不传 = 整个仓库）里有不在这次提交中的改动时报错退出
require_clean() {
  load_dirty
  files=$dirty
  if [ $# -gt 0 ]; then
    files=''
    for f in $dirty; do
      for d do
        case $f in "$d"/*)
          files="${files}${f}
"
          break
          ;;
        esac
      done
    done
  fi
  [ -z "$files" ] && return 0
  echo '要检查的包里有未暂存的改动或未跟踪的文件，类型检查的结果不代表这次提交：'
  printf '%s\n' $files | sed 's/^/  /'
  echo '把它们 git add 进这次提交；或先 git stash push --keep-index --include-untracked 收起来，提交后 git stash pop'
  exit 1
}

# 根目录的 typecheck 脚本检查全部：单包项目，以及选不出部分包的 npm / yarn workspaces
run_root_typecheck() {
  if ! has_key typecheck; then
    echo "$1"
    exit 0
  fi
  require_clean
  run_tool "$header" npm run --silent typecheck
  exit 0
}

# 文件所在包的目录（相对仓库根目录，根目录为 .）
# 用参数展开代替 dirname：每个暂存文件的每一层目录都要走一遍，不必每次启动一个进程
package_dir() {
  dir=$1
  while :; do
    case $dir in
      */*) dir=${dir%/*} ;;
      *) dir=. ;;
    esac
    if [ "$dir" = . ] || [ -f "$dir/package.json" ]; then break; fi
  done
  echo "$dir"
}

# pnpm-workspace.yaml 声明了子包：有顶层的 packages 字段（缩进的是别的设置的子字段），且不是空数组
pnpm_workspace() {
  [ -f pnpm-workspace.yaml ] || return 1
  packages=$(grep -E "^[\"']?packages[\"']?[[:space:]]*:" pnpm-workspace.yaml) || return 1
  ! printf '%s\n' "$packages" | grep -q -E ':[[:space:]]*\[[[:space:]]*\][[:space:]]*(#.*)?$'
}

# 只判断一次，下面多处要用
is_pnpm_workspace=false
if pnpm_workspace; then is_pnpm_workspace=true; fi
has_turbo=false
if [ -f turbo.json ] || [ -f turbo.jsonc ]; then has_turbo=true; fi

if [ "$is_pnpm_workspace" = false ] && ! has_key workspaces; then
  run_root_typecheck 'package.json 中没有 typecheck 脚本，跳过'
fi

if ! git grep -q -E '"typecheck"[[:space:]]*:' -- package.json '*/package.json'; then
  echo '没有包提供 typecheck 脚本，跳过'
  exit 0
fi

# 根目录本身是一个包（见开头的说明）。有 turbo 时 turbo 只运行声明过的根任务，所以看 turbo.json；没有时看 dependencies。
# 只看 dependencies：工具型的根目录也常在 devDependencies 里用 workspace: 依赖本地的配置包，它的 typecheck 一般检查全部包
root_has_workspace_dependency() {
  node -e 'const d = require("./package.json").dependencies ?? {}; process.exit(Object.values(d).some((v) => String(v).startsWith("workspace:")) ? 0 : 1)'
}
root_is_package=false
if [ "$has_turbo" = true ]; then
  if cat turbo.json turbo.jsonc 2>/dev/null | grep -q -E '"//#typecheck"[[:space:]]*:'; then root_is_package=true; fi
elif [ "$is_pnpm_workspace" = true ] && root_has_workspace_dependency; then
  root_is_package=true
fi

# 去重后的包目录，每行一个；根目录（.）只在它本身是一个包时保留
dirs=$(for f do package_dir "$f"; done | sort -u)
if [ "$root_is_package" = false ]; then
  dirs=$(printf '%s\n' "$dirs" | grep -vxF . || true)
fi
if [ -z "$dirs" ]; then
  echo '暂存文件都不属于任何子包，跳过'
  exit 0
fi

if [ "$has_turbo" = true ]; then
  require_tool turbo turbo.json turbo.jsonc # 有配置文件：没装就报错退出，不会返回 1
  runner=turbo
elif [ "$is_pnpm_workspace" = true ]; then
  runner=pnpm
else
  run_root_typecheck '根目录 package.json 中没有 typecheck 脚本（npm / yarn workspaces 需要 turbo 才能只检查部分包），跳过'
fi

# 把目录换成 filter 参数；根目录是一个包时，pnpm 要加 --include-workspace-root 才会选中它（包括作为依赖方），turbo 不用
set --
[ "$root_is_package" = true ] && [ "$runner" = pnpm ] && set -- --include-workspace-root
# turbo 和 pnpm 都接受「--filter 值」两个参数的写法
for d in $dirs; do
  set -- "$@" --filter "...{./${d}}"
done

# 有不在这次提交中的改动时，才去查会被检查的包（包括依赖方）有哪些，看这些改动是否落在其中（要多启动一次 turbo / pnpm）
load_dirty
if [ -n "$dirty" ]; then
  if [ "$runner" = turbo ]; then
    planned=$(node_modules/.bin/turbo run typecheck --dry=json "$@" 2>/dev/null || true)
    if printf '%s\n' "$planned" | grep -q -E '^ *"taskId": "//#typecheck"'; then
      # 要检查根目录这个包：理由同下面 pnpm 的，按整个仓库算
      require_clean
    else
      require_clean $(printf '%s\n' "$planned" | sed -n 's/^ *"directory": "\(.*\)",*$/\1/p')
    fi
  elif printf '%s\n' "$dirs" | grep -qxF .; then
    # 要检查根目录这个包：它的 typecheck 读哪些文件看不出来（经 import 还会读到子包的源码），按整个仓库算，不用再问 pnpm
    require_clean
  else
    # pwd -P：pnpm 给出的是解析过软链接的真实路径。从软链接路径进入仓库时（如 macOS 的 /tmp），
    # 继承来的 PWD 是软链接路径，pwd 会原样返回它，前缀对不上
    root=$(pwd -P)
    # 去掉根目录前缀，变成相对路径（根目录记为 .）。用 shell 的前缀删除按字面匹配，路径里的 [ | 等不会被当成正则
    checked=''
    for dir in $(pnpm -r "$@" exec pwd 2>/dev/null); do
      if [ "$dir" = "$root" ]; then dir=.; else dir=${dir#"$root"/}; fi
      checked="${checked}${dir}
"
    done
    # 根目录作为依赖方被选中时，同上按整个仓库算
    if printf '%s\n' "$checked" | grep -qxF .; then
      require_clean
    else
      require_clean $checked
    fi
  fi
fi

if [ "$runner" = turbo ]; then
  run_tool "$header" node_modules/.bin/turbo run typecheck --output-logs=errors-only "$@"
else
  run_tool "$header" pnpm -r --if-present "$@" run typecheck
fi
