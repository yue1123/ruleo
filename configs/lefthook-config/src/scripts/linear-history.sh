#!/bin/sh
# 不让新的合并提交（有两个以上父提交的）进入远端，提交历史保持一条直线。
#
#   linear-history.sh pre-push <远端>            由 pre-push/linear-history.yml 调用，要推送的分支由 git 从标准输入给出，
#                                                每行「<本地 ref> <本地提交> <远端 ref> <远端提交>」
#   linear-history.sh check <目标分支> [<提交>]  给 CI 用：<提交>（默认 HEAD）比目标分支多出来的提交里不能有合并提交
#
# 只看新增的：仓库里原来就有的合并提交不报。推送时哪些算新增（见 check_push）：
#   推主分支：远端这个分支还没有的都算。功能分支里的合并提交就算已经用 --no-verify 推上去过，快进到主分支时也会拦下
#   推其他分支：远端任何分支都没有的才算。同步主分支、从旧的发布分支拉新分支时，带过来的旧合并提交不报
# 远端的分支看本地的 refs/remotes（上次 fetch、push 时的），不联网
set -eu

mode=${1:-}
[ $# -gt 0 ] && shift

# report <哪里> <git log 的范围参数>...：范围里有合并提交时打印说明和清单，返回 1
report() {
  where=$1
  shift
  # --no-show-signature：用户开了 log.showSignature 时会多出几行签名信息
  merges=$(git --no-pager log --merges --no-color --no-show-signature --format='  %h %s' "$@")
  [ -z "$merges" ] && return 0
  count=$(printf '%s\n' "$merges" | wc -l | tr -d ' ')
  printf '%s有 %s 个合并提交，提交历史要保持一条直线：\n' "$where" "$count"
  printf '%s\n' "$merges" | sed -n 1,10p
  [ "$count" -gt 10 ] && printf '  ……只列出前 10 个\n'
  return 1
}

# 全是 0 的哈希：本地一侧表示删除分支，远端一侧表示分支还不存在
is_zero() {
  case $1 in
    *[!0]*) return 1 ;;
  esac
}

# is_main_branch <远端> <分支名>：远端的默认分支（clone 时记在 refs/remotes/<远端>/HEAD，自己 git remote add 的没有），或名字是 main、master
is_main_branch() {
  case $2 in
    main | master) return 0 ;;
  esac
  [ "$(git symbolic-ref -q "refs/remotes/$1/HEAD" 2>/dev/null)" = "refs/remotes/$1/$2" ]
}

# check_push <远端> <本地提交> <远端 ref> <远端提交>
check_push() {
  # 只看分支：标签指向的提交由分支带上去
  case $3 in
    refs/heads/*) branch=${3#refs/heads/} ;;
    *) return 0 ;;
  esac
  is_zero "$2" && return 0

  # 远端原来的提交，本地没有这个对象（别人刚推的、还没 fetch）时不能用
  known=''
  if ! is_zero "$4" && git cat-file -e "$4^{commit}" 2>/dev/null; then known=$4; fi

  if [ -n "$known" ] && is_main_branch "$1" "$branch"; then
    report "要推送到 ${branch} 的提交里" "$2" --not "$known"
  else
    report "要推送到 ${branch} 的提交里" "$2" --not --remotes ${known:+"$known"}
  fi
}

case $mode in
  pre-push)
    remote=$1
    # 本地没有任何远端分支的记录：第一次推送。把带着旧合并提交的仓库推到新建的空远端时不拦
    [ -z "$(git for-each-ref --count=1 refs/remotes)" ] && exit 0
    status=0
    while read -r _ local_commit remote_ref remote_commit; do
      check_push "$remote" "$local_commit" "$remote_ref" "$remote_commit" || status=1
    done
    exit $status
    ;;
  check)
    if [ $# -eq 0 ]; then
      echo '缺少目标分支，用法：linear-history.sh check <目标分支> [<提交>]，如 linear-history.sh check origin/main' >&2
      exit 2
    fi
    base=$1 head=${2:-HEAD}
    # 浅克隆里提交记录是截断的：可能漏掉合并提交，也可能把目标分支已有的算成新增
    if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
      echo '提交记录不完整（浅克隆），查不准：CI 里要拉取完整的提交记录，GitLab 设 GIT_DEPTH: 0，GitHub Actions 给 actions/checkout 设 fetch-depth: 0' >&2
      exit 2
    fi
    for commit in "$base" "$head"; do
      if ! git rev-parse -q --verify "${commit}^{commit}" >/dev/null; then
        echo "找不到 ${commit}：先用 git fetch 拉取这个分支" >&2
        exit 2
      fi
    done
    report "比 ${base} 多出来的提交里" "$head" --not "$base" && exit 0
    echo '改用 rebase 同步目标分支，不要 merge：git rebase <目标分支>，再 git push --force-with-lease'
    exit 1
    ;;
  *)
    echo "未知模式：${mode}（可用：pre-push、check）" >&2
    exit 2
    ;;
esac
