# 供 oxlint.sh / eslint.sh / format.sh / secrets.sh 引用（. 导入，不单独执行）：判断项目是否装了某个工具、执行它。
# 工具从仓库根目录的 node_modules/.bin 调用，不经过 pnpm exec，与包管理器无关。

# require_tool <依赖名> [配置文件 glob...]
#   已安装（node_modules/.bin/<依赖名> 存在）      → 返回 0
#   未安装，但根 package.json 声明了它或有它的配置 → 说明忘了安装依赖，报错退出（exit 1）
#   未安装，也没有使用迹象                         → 项目不用这个工具，打印「跳过」并返回 1（调用方 exit 0）
require_tool() {
  tool=$1
  shift
  [ -e "node_modules/.bin/$tool" ] && return 0

  reason=''
  if [ -f package.json ] && grep -q "\"$tool\"[[:space:]]*:" package.json; then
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
