/**
 * 联网失败里「连不上」的那一种：域名解析不了、连接被拒、超时、网络不可达、握手时连接断了。
 * 内核（查新版本）和插件（git 拉取、推送）用同一套判断：失败原因是 git、包管理器的输出或 Node 的报错，
 * 认的是 curl、ssh、Node 自己的英文原文，git 的界面语言是中文时也一样。
 * 鉴权失败、地址写错、源里没有这个包都不算：那些检查网络没有用。
 */

/** 只要原文里有一条，就是连不上 */
const UNREACHABLE = [
  // curl（git 的 https）、ssh：Could not resolve host: x / Could not resolve hostname x
  /\bcould(?: not|n't) resolve (?:host|proxy)/iu,
  /\btemporary failure in name resolution\b/iu,
  /\bname or service not known\b/iu,
  /\bnodename nor servname provided\b/iu,
  // curl：Failed to connect to x port 443 after 75000 ms: Couldn't connect to server
  /\bfailed to connect to\b/iu,
  /\bcouldn't connect to server\b/iu,
  /\b(?:connection|operation) timed out\b/iu,
  /\bconnection refused\b/iu,
  /\bconnection reset by peer\b/iu,
  /\bnetwork is unreachable\b/iu,
  /\bno route to host\b/iu,
  // 握手时连接断了：前面有代理、VPN 没连时常见（证书不对是 certificate problem，不算）
  /\bSSL_ERROR_SYSCALL\b/u,
  /\bsocket disconnected before secure TLS connection\b/iu,
  // Node（pnpm、npm 请求源时）
  /\b(?:ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ESOCKETTIMEDOUT|ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT|ERR_SOCKET_TIMEOUT)\b/u,
]

/** 从原文里找连不上的是哪个 host，按顺序试，前面的更准 */
const HOST = [
  /\bcould(?: not|n't) resolve (?:host|hostname|proxy):? '?([\w.-]+)/iu,
  /\bconnect to host ([\w.-]+) port\b/iu,
  /\bfailed to connect to ([\w.-]+) port\b/iu,
  /\bgetaddrinfo [A-Z_]+ ([\w.-]+)/u,
  /\bin connection to ([\w.-]+):\d+/u,
]

const ADDRESS = /\b[a-z][\d+.a-z-]*:\/\/[^\s'"]+/giu

/** 地址里的 host；不带用户名、密码，认不出时 undefined */
function hostOfAddress(address: string): string | undefined {
  try {
    const { hostname } = new URL(address)
    return hostname === '' ? undefined : hostname
  } catch {
    return undefined
  }
}

function hostIn(detail: string): string | undefined {
  for (const pattern of HOST) {
    const host = pattern.exec(detail)?.[1]?.replace(/\.+$/u, '')
    if (host !== undefined && host !== '') return host
  }
  for (const [address] of detail.matchAll(ADDRESS)) {
    const host = hostOfAddress(address)
    if (host !== undefined) return host
  }
  return undefined
}

interface UnreachableOptions {
  /** 等太久被结束了（execFile 的 timeout）：原文里多半什么都没有，也算连不上 */
  isTimedOut?: boolean
  /** 原文里没写 host 时，说连不上的是什么（如「团队仓库」，前面不加空格） */
  target?: string
}

/**
 * 失败原因说的是连不上时，给出报错第一行：一句完整的改法，后面是连不上哪个 host；别的失败 undefined。
 * 调用方把自己原来的说明和原文接在后面（另起一行）。返回的文字里只有 host，不会带出地址里的密码
 */
export function unreachableHint(
  detail: string,
  options: UnreachableOptions = {},
): string | undefined {
  const isUnreachable =
    options.isTimedOut === true || UNREACHABLE.some((pattern) => pattern.test(detail))
  if (!isUnreachable) return undefined
  const host = hostIn(detail)
  const what =
    host === undefined
      ? options.target === undefined
        ? '网络连不上'
        : `连不上${options.target}`
      : `连不上 ${host}`
  const why = options.isTimedOut === true ? `${what}，等了太久没有结果` : what
  return `检查网络，需要连 VPN 才能访问的先连上，再重试：${why}。`
}
