/**
 * `ruleo completion`：往家目录写补全脚本、在启动文件里引用它；补全脚本在真的 bash、zsh、fish 里能用。
 * 家目录指到临时目录（useHome），不会写到这台机器真的启动文件里
 */

import path from 'node:path'
import { userInfo } from 'node:os'
import { it, expect, describe } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

import { runCli } from '../../src/testing.ts'
import { BIN, project, useHome, HELLO_PROJECT } from '../helpers.ts'
import { FISH_SCRIPT, POSIX_SCRIPT } from '../../src/plugins/completion/scripts.ts'

const home = useHome()

function read(file: string): string {
  return readFileSync(path.join(home.current, file), 'utf8')
}

/** shell 在哪；这台机器上没有时 undefined */
function locate(shell: string): string | undefined {
  const { status, stdout } = spawnSync('sh', ['-c', `command -v ${shell}`], { encoding: 'utf8' })
  return status === 0 ? stdout.trim() : undefined
}

const BASH = locate('bash')
const ZSH = locate('zsh')
const FISH = locate('fish')

describe('ruleo completion', () => {
  it('zsh：写入 ~/.ruleorc，在 ~/.zshrc 末尾加一行引用；再运行只更新脚本，不重复加', async () => {
    writeFileSync(path.join(home.current, '.zshrc'), 'export EDITOR=vim')
    const first = await runCli(['completion'], { env: { SHELL: '/bin/zsh' } })
    expect(first.exitCode).toBe(0)
    expect(first.stdout).toContain('写入了 ~/.ruleorc')
    expect(first.stdout).toContain('在 ~/.zshrc 末尾加了一行，引用 ~/.ruleorc')
    expect(read('.ruleorc')).toBe(POSIX_SCRIPT)
    const zshrc = read('.zshrc')
    expect(zshrc).toMatch(/^export EDITOR=vim\n\n# ruleo 的命令补全/u)
    expect(zshrc).toContain('. "$HOME/.ruleorc"')

    writeFileSync(path.join(home.current, '.ruleorc'), '旧版本的脚本')
    const second = await runCli(['completion', '--json'], { env: { SHELL: '/bin/zsh' } })
    const [item] = (JSON.parse(second.stdout) as { items: { data: unknown }[] }).items
    expect(item?.data).toEqual({
      shell: 'zsh',
      files: [
        { role: 'script', path: path.join(home.current, '.ruleorc'), change: 'updated' },
        { role: 'startup', path: path.join(home.current, '.zshrc'), change: 'unchanged' },
      ],
    })
    expect(read('.ruleorc')).toBe(POSIX_SCRIPT)
    expect(read('.zshrc')).toBe(zshrc)
  })

  it('zsh 的启动文件按 ZDOTDIR 找；没有时新建', async () => {
    const zdotdir = project({})
    await runCli(['completion'], { env: { SHELL: '/bin/zsh', ZDOTDIR: zdotdir } })
    expect(readFileSync(path.join(zdotdir, '.zshrc'), 'utf8')).toContain('.ruleorc')
  })

  it('bash：--shell 优先于 SHELL；macOS 写 ~/.bash_profile，其余写 ~/.bashrc', async () => {
    const { exitCode } = await runCli(['completion', '--shell', 'bash'], {
      env: { SHELL: '/bin/zsh' },
    })
    expect(exitCode).toBe(0)
    const startup = process.platform === 'darwin' ? '.bash_profile' : '.bashrc'
    expect(read(startup)).toContain('.ruleorc')
    expect(read('.ruleorc')).toBe(POSIX_SCRIPT)
  })

  it('fish：写进 fish 的补全目录，不改配置', async () => {
    const { stdout } = await runCli(['completion', '--shell', 'fish'], { env: {} })
    expect(stdout).toContain('写入了 ~/.config/fish/completions/ruleo.fish')
    expect(read('.config/fish/completions/ruleo.fish')).toBe(FISH_SCRIPT)
  })

  it('认不出 shell 时让人写 --shell', async () => {
    const { exitCode, stderr } = await runCli(['completion'], { env: { SHELL: '/bin/sh' } })
    expect(exitCode).toBe(2)
    expect(stderr).toMatch(/^加上 --shell zsh\|bash\|fish/u)
  })

  it('--patch 报错，不写任何文件', async () => {
    const { exitCode, stdout } = await runCli(['completion', '--patch', '--json'], {
      env: { SHELL: '/bin/zsh' },
    })
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout)).toMatchObject({ error: { code: 'COMPLETION_PATCH_UNSUPPORTED' } })
    expect(existsSync(path.join(home.current, '.ruleorc'))).toBe(false)
    expect(existsSync(path.join(home.current, '.zshrc'))).toBe(false)
  })

  it.skipIf(process.platform !== 'darwin')(
    'macOS 的 bash：加在已有的 ~/.profile 里，不新建 ~/.bash_profile 把它盖住',
    async () => {
      writeFileSync(path.join(home.current, '.profile'), 'export PATH=$HOME/bin:$PATH\n')
      await runCli(['completion', '--shell', 'bash'], { env: {} })
      expect(read('.profile')).toBe(
        `export PATH=$HOME/bin:$PATH\n\n# ruleo 的命令补全（ruleo completion 加的）\n[ -f "$HOME/.ruleorc" ] && . "$HOME/.ruleorc"\n`,
      )
      expect(existsSync(path.join(home.current, '.bash_profile'))).toBe(false)
    },
  )

  it.skipIf(userInfo().uid === 0)('启动文件写不了时给出要加的两行，脚本照样写好', async () => {
    const zshrc = path.join(home.current, '.zshrc')
    writeFileSync(zshrc, 'export EDITOR=vim\n')
    chmodSync(zshrc, 0o444)
    const { exitCode, stdout } = await runCli(['completion', '--json'], {
      env: { SHELL: '/bin/zsh' },
    })
    const { error } = JSON.parse(stdout) as { error: { code: string; message: string } }
    expect(exitCode).toBe(2)
    expect(error.code).toBe('COMPLETION_STARTUP_READONLY')
    expect(error.message).toContain('. "$HOME/.ruleorc"')
    expect(read('.zshrc')).toBe('export EDITOR=vim\n')
    expect(read('.ruleorc')).toBe(POSIX_SCRIPT)
  })

  it('PATH 里没有 ruleo 时提醒：补全只对直接敲的 ruleo 生效', async () => {
    const { stderr } = await runCli(['completion'], { env: { SHELL: '/bin/zsh', PATH: '' } })
    expect(stderr).toContain('PATH 里没有 ruleo')
  })
})

/** 最前面有一个 ruleo（运行本包的源码）的 PATH */
function pathWithRuleo(): string {
  const directory = project({})
  const file = path.join(directory, 'ruleo')
  writeFileSync(file, `#!/bin/sh\nexec "${process.execPath}" "${BIN}" "$@"\n`)
  chmodSync(file, 0o755)
  return `${directory}${path.delimiter}${process.env.PATH ?? ''}`
}

describe('补全脚本', () => {
  const cwd = project(HELLO_PROJECT)

  it.skipIf(BASH === undefined)(
    'bash：按 COMP_LINE 补出候选；按 COMP_WORDBREAKS 分词，只给最后一段',
    () => {
      const script = path.join(project({}), 'ruleorc')
      writeFileSync(script, POSIX_SCRIPT)
      const probe = `
source "$1"
try() { COMP_LINE="$1"; COMP_POINT=\${#1}; COMPREPLY=(); _ruleo; echo "\${COMPREPLY[*]}"; }
try "ruleo hello:s"
try "ruleo hello:greet --tone="
try "ruleo hello:sub "
COMP_WORDBREAKS="\${COMP_WORDBREAKS//=/}"
try "ruleo hello:greet --tone=w"
`
      const { stdout, stderr, status } = spawnSync(BASH ?? 'bash', ['-c', probe, 'bash', script], {
        cwd,
        encoding: 'utf8',
        env: { PATH: pathWithRuleo(), HOME: home.current },
      })
      expect(stderr).toBe('')
      expect(status).toBe(0)
      // hello:s 在 bash 里是 hello、:、s 三个词，替换的是 s；COMP_WORDBREAKS 里没有 = 时（npm 的补全脚本会去掉它）整个词替换
      expect(stdout.split('\n')).toEqual(['sub', 'warm cold', 'echo pass', '--tone=warm', ''])
    },
    30_000,
  )

  it.skipIf(ZSH === undefined)('zsh：source 后注册了 ruleo 的补全函数', () => {
    const script = path.join(project({}), 'ruleorc')
    writeFileSync(script, POSIX_SCRIPT)
    const { stdout, stderr, status } = spawnSync(
      ZSH ?? 'zsh',
      ['-f', '-c', `source ${script}; print -r -- $_comps[ruleo]`],
      { encoding: 'utf8', env: { HOME: home.current, PATH: process.env.PATH } },
    )
    expect(stderr).toBe('')
    expect(status).toBe(0)
    expect(stdout).toBe('_ruleo\n')
  })

  it.skipIf(FISH === undefined)(
    'fish：complete -C 补出候选和说明',
    () => {
      const config = path.join(home.current, '.config/fish/completions')
      mkdirSync(config, { recursive: true })
      writeFileSync(path.join(config, 'ruleo.fish'), FISH_SCRIPT)
      const { stdout, status } = spawnSync(FISH ?? 'fish', ['-c', "complete -C 'ruleo hello:g'"], {
        cwd,
        encoding: 'utf8',
        env: {
          HOME: home.current,
          XDG_CONFIG_HOME: path.join(home.current, '.config'),
          PATH: pathWithRuleo(),
        },
      })
      expect(status).toBe(0)
      expect(stdout).toBe('hello:greet\t打个招呼\n')
    },
    30_000,
  )
})
