/**
 * 内核和进程之间的接口：内核不直接读 process，要用的都从这里拿。
 * 真实运行时由 src/bin.ts 接到进程上，测试里由 src/testing.ts 接到内存里的字符串上。
 */
export interface Io {
  cwd: string
  env: Readonly<Record<string, string | undefined>>
  /** stdin 和 stdout 都接着终端 */
  isTTY: boolean
  /** Ctrl+C 或进程被终止时触发 */
  signal: AbortSignal
  /** 这次运行的结果，整个运行只写一次 */
  stdout: (text: string) => void
  /** 日志、调试信息和报错，随时写 */
  stderr: (text: string) => void
}

/** 环境变量算不算打开：没设、空字符串、0、false 都算没开 */
export function isEnabled(value: string | undefined): boolean {
  return value !== undefined && !['', '0', 'false'].includes(value.toLowerCase())
}
