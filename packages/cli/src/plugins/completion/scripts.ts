/**
 * 各个 shell 的补全脚本。脚本本身不知道有哪些命令：按下 Tab 时运行 `ruleo __complete <词…>`，
 * 由内核按注册表算出候选（src/core/command-line/complete.ts），项目插件的命令也补得出来，升级 ruleo 也不用重装脚本。
 *
 * 调用的是命令行上的第一个词（敲的是 `ruleo` 就是 PATH 里的 ruleo，敲的是路径就是那个路径），不写死安装位置。
 * `__complete` 输出的第一行是方式：`words` 补后面的候选（`值\t说明`），`files` 交给 shell 补文件路径。
 */

/**
 * `~/.ruleorc`：bash 和 zsh 共用一份，按正在运行的 shell 选一段。两段都要能被另一个 shell 解析
 * （只是不执行）：各自的写法只放在函数体和运行时才展开的地方，`test/completion/` 用两个 shell 都 source 一遍
 */
export const POSIX_SCRIPT = `# ruleo 的命令补全：由 ruleo completion 生成，重新运行会覆盖，不要手改
if [ -n "\${ZSH_VERSION-}" ]; then
  _ruleo() {
    local -a lines candidates
    local line value
    lines=("\${(@f)$("\${words[1]}" __complete "\${(@)words[2,CURRENT]}" 2>/dev/null)}")
    if [[ "\${lines[1]}" == files ]]; then
      _files
      return
    fi
    for line in "\${(@)lines[2,-1]}"; do
      [[ -z "$line" ]] && continue
      value="\${line%%$'\\t'*}"
      value="\${value//:/\\\\:}"
      if [[ "$line" == *$'\\t'* ]]; then
        candidates+=("$value:\${line#*$'\\t'}")
      else
        candidates+=("$value")
      fi
    done
    (( \${#candidates} )) && _describe -t ruleo-values ruleo candidates
  }
  if ! (( \${+functions[compdef]} )); then
    autoload -Uz compinit && compinit
  fi
  compdef _ruleo ruleo ru
elif [ -n "\${BASH_VERSION-}" ]; then
  _ruleo() {
    local line="\${COMP_LINE:0:COMP_POINT}"
    local -a words
    read -r -a words <<< "$line"
    case "$line" in *[[:space:]]) words+=("") ;; esac
    local current="\${words[\${#words[@]}-1]}"
    local output
    output="$("\${words[0]}" __complete "\${words[@]:1}" 2>/dev/null)" || return 0
    local mode="\${output%%$'\\n'*}"
    COMPREPLY=()
    if [ "$mode" = files ]; then
      # 候选是空的：交给 readline 补文件路径（bash 3.2 没有 compopt，靠下面注册时的 -o default）
      compopt -o default 2>/dev/null
      return 0
    fi
    # bash 在 COMP_WORDBREAKS 里的字符处把词分开，只替换最后一段：候选去掉这之前已经写了的部分。
    # 默认有 = 和 :，但有的配置会去掉（npm 的补全脚本就去掉了 =），要按实际的值
    local kept="$current"
    case "$COMP_WORDBREAKS" in *=*) kept="\${kept##*=}" ;; esac
    case "$COMP_WORDBREAKS" in *:*) kept="\${kept##*:}" ;; esac
    local written="\${current:0:\${#current}-\${#kept}}"
    local candidate
    # 去掉第一行的方式，剩下的每行一个候选
    while IFS= read -r candidate; do
      candidate="\${candidate%%$'\\t'*}"
      [ -n "$candidate" ] && COMPREPLY+=("\${candidate#"$written"}")
    done <<< "\${output#"$mode"}"
    return 0
  }
  if type compopt >/dev/null 2>&1; then
    complete -F _ruleo ruleo ru
  else
    complete -o default -F _ruleo ruleo ru
  fi
fi
`

/** fish 的补全目录里的 `ruleo.fish`：打开 shell 后第一次补 ruleo 时 fish 自己加载，不用改配置 */
export const FISH_SCRIPT = String.raw`# ruleo 的命令补全：由 ruleo completion 生成，重新运行会覆盖，不要手改
function __ruleo_complete
    set -l tokens (commandline -opc)
    set -l current (commandline -ct)
    set -l lines ($tokens[1] __complete $tokens[2..-1] "$current" 2>/dev/null)
    or return
    if test "$lines[1]" = files
        __fish_complete_path "$current"
        return
    end
    printf '%s\n' $lines[2..-1]
end
complete -c ruleo -f -a '(__ruleo_complete)'
`
