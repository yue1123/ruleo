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

# is_revert <提交信息>：git revert 生成的提交。标题是 git 写的 Revert "<目标提交的标题>"（还原一个 revert 时是 Reapply "…"），
# 正文里有 git 写的 This reverts commit <哈希>；两样都有才算，只是自己把标题写成 Revert 开头的不算。
# 没有冲突的 git revert 不触发 commit-msg；有冲突、解决后 git revert --continue（或 git commit）时才会走到这里
is_revert() {
  case $1 in
    'Revert "'* | 'Reapply "'*) ;;
    *) return 1 ;;
  esac
  printf '%s\n' "$1" | grep -qE '^This reverts commit [0-9a-f]{7,64}[.,]'
}

# without_revert_lines：从标准输入读正文，去掉 git revert 写的那几行，留下自己另加的说明。
# 还原普通提交是一行「This reverts commit <哈希>.」，还原 merge 提交是两行
# 「This reverts commit <哈希>, reversing」「changes made to <哈希>.」
without_revert_lines() {
  grep -vE '^(This reverts commit [0-9a-f]{7,64}(\.|, reversing)|changes made to [0-9a-f]{7,64}\.)$' || true
}

# is_merge_or_rebase：正在 merge 或 rebase。提交信息是 git 写的，或者照抄原来的提交，不检查。
# 看 git 目录里的状态文件，不看提交记录：仓库还没有任何提交时也能用；不在 git 仓库里时当作没有
is_merge_or_rebase() {
  for state in MERGE_HEAD rebase-merge rebase-apply; do
    file=$(git rev-parse --git-path "$state" 2>/dev/null) || return 1
    if [ -e "$file" ]; then return 0; fi
  done
  return 1
}
