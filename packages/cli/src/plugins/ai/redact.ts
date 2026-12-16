/**
 * 团队仓库的地址里可能带着密码或 token（`https://用户:token@host/…`、`https://token@host/…`）：
 * 输出、报错和日志里都换成 `***`。`ssh://git@host` 的用户名不是密钥，留着。
 */
export function redact(text: string): string {
  return text
    .replaceAll(/\b(https?:\/\/)[^\s/'"]+@/giu, '$1***@')
    .replaceAll(/\b([a-z][a-z\d+.-]*:\/\/[^\s:/@'"]+):[^\s/'"]+@/giu, '$1:***@')
}
