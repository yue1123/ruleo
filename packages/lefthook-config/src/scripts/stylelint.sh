#!/bin/sh
# 用 stylelint 检查并自动修复暂存的样式文件（修复结果由 lefthook 的 stage_fixed 重新暂存）
# 用法：stylelint.sh 文件...（lefthook 传入匹配 glob 的 {staged_files}）
# 没装 stylelint 时：项目没用它就跳过；声明了却没装就报错（见 tool.sh）
# .vue 文件需要使用方的配置为它指定 customSyntax（如 postcss-html，stylelint-config-recommended-vue 已包含），
# 没指定时 stylelint 会把整个文件当 CSS 解析而报错，所以先用 --print-config 确认，没指定就不检查 .vue
set -eu
. "$(dirname "$0")/tool.sh"

require_tool stylelint .stylelintrc* stylelint.config.* || exit 0

# 跳过压缩产物（见 tool.sh 的 is_minified）；配置没给 .vue 指定 customSyntax 时也跳过 .vue（只看第一个 .vue 文件解析出的配置）
vue_ok=''
for f do
  shift
  is_minified "$f" && continue
  case $f in
    *.vue)
      if [ -z "$vue_ok" ]; then
        # 解析配置出错（如 customSyntax 指定的模块没装）时照常检查，由下面真正运行时报出来
        if config=$(node_modules/.bin/stylelint --print-config "$f" 2>/dev/null); then
          case $config in
            *'"customSyntax"'*) vue_ok=yes ;;
            *) vue_ok=no ;;
          esac
        else
          vue_ok=yes
        fi
      fi
      [ "$vue_ok" = yes ] || continue
      ;;
  esac
  set -- "$@" "$f"
done
[ "$vue_ok" = no ] && echo 'stylelint 配置没有为 .vue 指定 customSyntax，跳过 .vue 文件'
[ $# -eq 0 ] && exit 0
# --allow-empty-input：暂存文件都被 .stylelintignore 忽略时不报错
run_tool 'stylelint 检查未通过（能自动修复的已修复），剩下的问题：' node_modules/.bin/stylelint --fix --max-warnings=0 \
  --allow-empty-input --cache --cache-location node_modules/.cache/stylelint-lefthook/ "$@"
