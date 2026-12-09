# 供 commit-body.sh / commit-no-co-author.sh / conventional-commits.sh 引用（. 导入，不单独执行）

# commit_message <提交信息文件>：去掉 git 不会写进提交的部分
#   - git commit -v 时剪刀线（# ------------------------ >8 ------------------------）之后的 diff
#   - # 开头的注释行
#   - 开头的空行（注释行已先删掉，所以第一行就是标题）
commit_message() {
  sed -e '/^# -\{24\} >8 -\{24\}$/,$d' -e '/^#/d' -e '/[^[:space:]]/,$!d' "$1"
}

# is_autosquash <提交信息>：git commit --fixup / --squash 生成的提交
is_autosquash() {
  case $1 in
    'fixup! '* | 'squash! '* | 'amend! '*) return 0 ;;
  esac
  return 1
}

# autosquash_rest <提交信息>：去掉标题后剩下的部分（去掉开头的空行），用于 git commit --fixup / --squash 生成的提交。
# 这类提交的标题是「fixup! 」「squash! 」「amend! 」加上 git 照抄的目标提交标题（可能嵌套，如 fixup! fixup! ...），
# 在 git rebase --autosquash 时合进目标提交（rebase 时 commit-msg 的规则不运行）。标题后面的部分：
#   amend!：替换目标提交的新信息（git commit --fixup=amend:<提交>）
#   squash!：合并时附加到目标提交信息后面的说明（git commit --squash=<提交>）
#   fixup!：一般没有
autosquash_rest() {
  printf '%s\n' "$1" | sed -e 1d -e '/[^[:space:]]/,$!d'
}
