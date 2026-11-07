#!/bin/sh
# 用 secretlint 扫描暂存文件中的密钥、令牌（规则集见 rules/secretlint.json）
# 用法：secrets.sh 文件...（lefthook 传入 {staged_files}）
# 没装 secretlint 时：项目没用它就跳过；声明了却没装就报错（见 tool.sh）
set -eu
. "$(dirname "$0")/tool.sh"

require_tool secretlint .secretlintrc .secretlintrc.json .secretlintrc.yml .secretlintrc.yaml .secretlintrc.js || exit 0
run_tool '疑似提交了密钥或令牌：' node_modules/.bin/secretlint --secretlintrc "$(dirname "$0")/../rules/secretlint.json" "$@"
