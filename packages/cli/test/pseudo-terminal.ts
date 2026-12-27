/** 真的伪终端：用 python3 的 pty 模块起命令、按步骤写按键。没有 python3 的机器上跳过用它的用例（`terminal.ts` 的 `hasPython`） */

import { expect } from 'vitest'
import { spawnSync } from 'node:child_process'

import { humanEnvironment } from './terminal.ts'

/**
 * 在伪终端里运行命令：子进程是会话首进程，伪终端是它的控制终端，和在真终端里一样，Ctrl+C 发给前台进程组。
 * 按 steps 依次等输出里出现某段文字、写入按键；写入时带 `mark` 的从那一刻开始计时。最后等进程退出，
 * 输出退出码、计时、退出那一刻 `marker` 文件在不在、过一会儿还有没有 `leftover` 匹配的进程
 */
const DRIVER = `
import fcntl, json, os, pty, re, select, struct, subprocess, sys, termios, time

config = json.loads(sys.argv[1])
pid, fd = pty.fork()
if pid == 0:
    # 新开的伪终端是 0 行 0 列，真终端都有大小：clack 按列数折行，0 列时每个字一行
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack('HHHH', 30, 100, 0, 0))
    os.chdir(config['cwd'])
    os.execv(config['argv'][0], config['argv'])

output = b''
status = None

# 列表上了色（mode.color），要等的字中间可能夹着颜色码：去掉转义序列再找
def seen(needle):
    return needle.encode() in re.sub(bytes([27]) + rb'[[0-9;?]*[A-Za-z]', b'', output)

def pump(seconds, needle=None):
    global output, status
    end = time.time() + seconds
    while time.time() < end:
        if needle is not None and seen(needle):
            return True
        if status is None:
            done, code = os.waitpid(pid, os.WNOHANG)
            if done:
                status = code
        ready, _, _ = select.select([fd], [], [], 0.05)
        if ready:
            try:
                data = os.read(fd, 65536)
            except OSError:
                data = b''
            output += data
            if not data and status is not None:
                break
        elif status is not None:
            break
    return needle is None or seen(needle)

def finish(error=None):
    print(json.dumps({'error': error, 'output': output.decode('utf-8', 'replace')}))
    sys.exit(0)

started = None
for step in config['steps']:
    if 'wait' in step and not pump(30, step['wait']):
        os.kill(pid, 9)
        finish('没等到：' + step['wait'])
    if 'write' in step:
        os.write(fd, step['write'].encode())
        if step.get('mark'):
            started = time.time()

while status is None:
    pump(60)
    if status is None:
        os.kill(pid, 9)
        finish('60 秒内没有退出')
elapsed = time.time() - (started or time.time())
marker = config.get('marker')
cleaned = marker is not None and os.path.exists(marker)
pump(0.5)
leftover = []
if config.get('leftover'):
    time.sleep(0.5)
    found = subprocess.run(['pgrep', '-f', config['leftover']], capture_output=True, text=True)
    # 要找的字也写在这个驱动自己的参数里：macOS 的 pgrep 不列出它的上级进程，Linux 的会列出来
    leftover = [found_pid for found_pid in found.stdout.split() if int(found_pid) != os.getpid()]
print(json.dumps({
    'exitCode': os.waitstatus_to_exitcode(status),
    'elapsed': elapsed,
    'cleaned': cleaned,
    'leftover': leftover,
    'output': output.decode('utf-8', 'replace'),
}))
`

export interface Step {
  wait?: string
  write?: string
  mark?: boolean
}

export interface Driven {
  error?: string
  exitCode: number
  elapsed: number
  cleaned: boolean
  leftover: string[]
  output: string
}

export interface DriveOptions {
  cwd?: string
  env?: Record<string, string | undefined>
  marker?: string
  leftover?: string
}

/** 在伪终端里运行 `argv`，按 steps 写按键，等它退出 */
export function driveTerminal(
  argv: string[],
  steps: Step[],
  // 用例可能在 CI 和 agent 里跑，这里默认要像人在终端里一样
  { cwd = process.cwd(), env: environment = humanEnvironment(), ...extra }: DriveOptions,
): Driven {
  const config = { cwd, argv, steps, ...extra }
  const result = spawnSync('python3', ['-I', '-c', DRIVER, JSON.stringify(config)], {
    encoding: 'utf8',
    env: environment,
  })
  const driven = JSON.parse(result.stdout) as Driven
  expect(driven.error, driven.output).toBeUndefined()
  return driven
}
