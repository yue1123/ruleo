/**
 * 找文字里的密钥：`ruleo ai push` 推回团队之前，内核记下报错（`ruleo bug` 用）之前。
 * 只认格式明确的（厂商的 token、私钥、JWT、带密码的连接串），不按「看起来像随机字符」猜：
 * ai push 命中就拒绝、没有跳过的参数，误报会让人推不了。只说在哪一行、是什么，不把内容打印出来。
 */

export interface Secret {
  kind: string
  /** 从 1 开始 */
  line: number
  /** 命中的原文：只用来和团队已经有的内容比较，不能输出 */
  text: string
}

const CONNECTION = '带密码的连接串'

const PATTERNS: [kind: string, pattern: RegExp][] = [
  // 内容可能在后面几行，也可能写成带 \n 的一个字符串；后面没有内容的（只是提到这一行）不算
  ['私钥', /-----BEGIN [A-Z\d ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]{0,300}?[A-Za-z\d+/]{40}/gu],
  ['AWS 的 access key', /\b(?:AKIA|ASIA)[A-Z\d]{16}\b/gu],
  ['GitHub token', /\b(?:gh[oprsu]_[A-Za-z\d]{36,}|github_pat_\w{50,})/gu],
  ['GitLab token', /\bglpat-[\w-]{20,}/gu],
  ['npm token', /\bnpm_[A-Za-z\d]{36}\b/gu],
  ['Slack token', /\bxox[abeoprs]-[\w-]{10,}/gu],
  ['Slack webhook', /hooks\.slack\.com\/services\/T\w+\/B\w+\/\w+/gu],
  ['Google API key', /\bAIza[\w-]{35}/gu],
  ['Stripe key', /\b[rs]k_live_[A-Za-z\d]{16,}/gu],
  // 要有数字：sk-your-api-key-goes-here 这样的占位不算
  ['OpenAI、Anthropic 的 API key', /\bsk-(?=[\w-]*\d)[\w-]{20,}/gu],
  ['JWT', /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/gu],
  ['Bearer token', /\bBearer\s+(?=[\w.~+/-]*\d)[\w.~+/-]{20,}/gu],
  [CONNECTION, /\b[a-z][a-z\d+.-]*:\/\/[^\s:/@"'`]+:[^\s@/"'`]+@[^\s"'`]+/gu],
]

/** 文档里的示例：占位的密码、变量、本机和保留域名 */
const EXAMPLE_CONNECTION =
  /:(?:\$.*|<.*|\{.*|\*+|x+|pass|password|passwd|secret|changeme)@|@(?:localhost|127\.0\.0\.1|(?:[\w-]+\.)*example\.(?:com|org|net))(?:[:/]|$)/iu

/** 每个密钥在第几行、是什么；`text` 只用来比较，不能输出 */
export function findSecrets(text: string): Secret[] {
  const secrets: Secret[] = []
  for (const [kind, pattern] of PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const [found] = match
      if (kind === CONNECTION && EXAMPLE_CONNECTION.test(found)) continue
      const line = text.slice(0, match.index).split('\n').length
      secrets.push({ kind, line, text: found })
    }
  }
  return secrets.toSorted((a, b) => a.line - b.line)
}

/** 把找到的密钥换成 `[去掉的密钥：种类]`，其余原样 */
export function redactSecrets(text: string): string {
  let redacted = text
  // 长的先换：私钥块里可能还套着别的格式
  const found = findSecrets(text).toSorted((a, b) => b.text.length - a.text.length)
  for (const { kind, text: secret } of found) {
    // 用函数：密钥里的 $ 不能被当成替换的特殊写法
    redacted = redacted.replaceAll(secret, () => `[去掉的密钥：${kind}]`)
  }
  return redacted
}
