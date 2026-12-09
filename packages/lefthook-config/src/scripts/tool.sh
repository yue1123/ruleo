# 供 oxlint.sh / eslint.sh / stylelint.sh / format.sh / secrets.sh / typecheck.sh / lockfile.sh 引用（. 导入，不单独执行）：
# 判断项目是否装了某个工具、执行它，以及几个共用的判断。
# 工具从仓库根目录的 node_modules/.bin 调用，不经过 pnpm exec，与包管理器无关。

# has_key <名字>：根目录 package.json 里有这个键（依赖名、脚本名、workspaces 等，不区分在哪一层）
has_key() {
  [ -f package.json ] && grep -q "\"$1\"[[:space:]]*:" package.json
}

# require_tool <依赖名> [配置文件...]（可以传 glob，如 .stylelintrc*：没匹配到时 glob 原样保留，不算存在）
#   已安装（node_modules/.bin/<依赖名> 存在）      → 返回 0
#   未安装，但根 package.json 声明了它或有它的配置 → 说明忘了安装依赖，报错退出（exit 1）
#   未安装，也没有使用迹象                         → 项目不用这个工具，打印「跳过」并返回 1（调用方 exit 0）
require_tool() {
  tool=$1
  shift
  [ -e "node_modules/.bin/$tool" ] && return 0

  reason=''
  if has_key "$tool"; then
    reason='根目录 package.json 中声明了它'
  fi
  for f in "$@"; do
    if [ -e "$f" ]; then
      reason="存在配置文件 $f"
      break
    fi
  done

  if [ -n "$reason" ]; then
    echo "未安装 ${tool}，但${reason}：先安装依赖（如 pnpm install）再提交"
    exit 1
  fi
  echo "项目未使用 ${tool}，跳过"
  return 1
}

# run_tool <失败时第一行的说明> <命令...>
#   成功：不输出
#   失败：第一行先打印说明，再打印工具的原始输出，以工具的退出码退出。
#   VS Code 等 Git 客户端提交失败时，弹窗只显示错误输出的第一行，所以第一行必须是一句完整的说明
run_tool() {
  header=$1
  shift
  status=0
  out=$("$@" 2>&1) || status=$?
  [ "$status" -eq 0 ] && return 0
  echo "$header"
  printf '%s\n' "$out"
  exit "$status"
}

# uncommitted_files [-- 路径...]：不在这次提交中的改动（未暂存的改动、未跟踪的文件），每行一个文件名
#   core.quotePath=false：否则含中文等非 ASCII 字符的路径会被转义并加上引号输出，和其他地方拿到的文件名对不上
uncommitted_files() {
  git -c core.quotePath=false diff --name-only "$@"
  git -c core.quotePath=false ls-files --others --exclude-standard "$@"
}

# is_minified <文件>：是否是直接提交的压缩产物（jquery.min.js、vue.runtime.esm-browser.prod.js、chart.min.v4.js、a.min.css 等），
# 这类文件不是手写的代码，lint 只会报一堆错，格式化会把它们展开。两个条件都满足才算：
#   1. 文件名里有单独的一段 min 或 prod（按点分隔：admin.js、product.js 不算）
#   2. 内容确实是压缩过的：有超过 500 个字符的行。webpack.prod.js、vite.config.prod.ts 这类手写的配置文件只满足第 1 条，照常检查
# 调用方逐个取出原参数，不是压缩产物的追加回去（文件名含空格也安全）：
#   for f do shift; is_minified "$f" || set -- "$@" "$f"; done
is_minified() {
  case ${1##*/} in
    *.min.* | *.prod.*) ;;
    *) return 1 ;;
  esac
  [ -f "$1" ] && awk 'length($0) > 500 { found = 1; exit } END { exit !found }' "$1"
}
