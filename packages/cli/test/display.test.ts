/** 运行中的显示：把写到 stderr 的内容还原成屏幕，看人看到的是什么；什么时候一个字都不写 */

import { stripVTControlCharacters } from 'node:util'
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { Io } from '../src/core/io.ts'
import type { CliRun, RunCliOptions } from '../src/testing.ts'

import { project } from './helpers.ts'
import { screenOf } from './terminal.ts'
import { runCli } from '../src/testing.ts'
import { createDisplay } from '../src/core/display.ts'

/** 比「过多久才画」长一点 */
const SHOWN = 250
const SIZE = { columns: 60, rows: 20 }

/** 转到第几帧和时间有关：统一成第一帧 */
const still = (line: string) => line.replace(/^[⠖⠲⠴⠦]/u, '⠖')

function setup(overrides: Partial<Io> = {}) {
  const abort = new AbortController()
  const output = { written: '' }
  const io = {
    env: {},
    stderrTerminal: SIZE,
    signal: abort.signal,
    stderr: (text: string) => {
      output.written += text
    },
    ...overrides,
  } as Io
  return { abort, output, display: createDisplay(io), screen: () => screenOf(output.written) }
}

describe('画面', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('过一会儿还没完才画；拿掉以后什么都不留', () => {
    const { display, output, screen } = setup()
    const row = display.add({ label: '拉取', status: 'running' })
    vi.advanceTimersByTime(150)
    expect(output.written).toBe('')
    vi.advanceTimersByTime(100)
    expect(screen()).toEqual(['⠖ 拉取', ''])
    row.remove()
    expect(screen()).toEqual([''])
    const { written } = output
    vi.advanceTimersByTime(1000)
    expect(output.written).toBe(written)
  })

  it('很快就完的不画', () => {
    const { display, output } = setup()
    display.add({ label: '拉取', status: 'running' }).remove()
    vi.advanceTimersByTime(1000)
    expect(output.written).toBe('')
  })

  it('转圈是 4 个点轮流空一个，转完一圈回到第一帧', () => {
    const { display, screen } = setup()
    display.add({ label: '拉取', status: 'running' })
    vi.advanceTimersByTime(200)
    const marks = Array.from({ length: 5 }, () => {
      const mark = screen()[0]?.charAt(0)
      vi.advanceTimersByTime(80)
      return mark
    })
    expect(marks).toEqual(['⠖', '⠲', '⠴', '⠦', '⠖'])
  })

  it('内容没变就不重画', () => {
    const { display, output } = setup()
    const row = display.add({ label: '拉取', detail: '第一步', status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    const { written } = output
    row.update({ detail: '第一步' })
    expect(output.written).toBe(written)
    row.update({ detail: '第二步' })
    expect(output.written).not.toBe(written)
  })

  it('几行各有各的状态；只有在跑的在转', () => {
    const { display, screen } = setup()
    const first = display.add({ label: 'a', detail: '第一步', status: 'running' })
    display.add({ label: 'b', detail: '等着', status: 'waiting' })
    vi.advanceTimersByTime(SHOWN)
    expect(screen()).toEqual(['⠖ a  第一步', '· b  等着', ''])
    vi.advanceTimersByTime(80)
    expect(screen()).toEqual(['⠲ a  第一步', '· b  等着', ''])
    for (const [status, mark] of [
      ['ok', '✓'],
      ['warning', '⚠'],
      ['issues', '✗'],
      ['error', '!'],
    ] as const) {
      first.update({ status, detail: undefined })
      expect(screen()).toEqual([`${mark} a`, '· b  等着', ''])
    }
  })

  it('日志插在上面，画着的还在最下面', () => {
    const { display, screen } = setup()
    display.write('还没画\n')
    display.add({ label: '拉取', status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    display.write('一行日志\n又一行\n')
    expect(screen().map((line) => still(line))).toEqual([
      '还没画',
      '一行日志',
      '又一行',
      '⠖ 拉取',
      '',
    ])
  })

  it('别的进程直接在终端里提问（ssh 要密码）：转圈时不盖掉它，光标也留在问题后面', () => {
    const { display, output, screen } = setup()
    display.add({ label: '拉取', status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    output.written += 'Enter passphrase: '
    vi.advanceTimersByTime(800)
    output.written += 'x'
    expect(screen().map((line) => still(line))).toEqual(['⠖ 拉取', 'Enter passphrase: x'])
  })

  it('放不下的截成一行，换行和控制字符去掉：折行以后就清不干净了', () => {
    const { display, screen } = setup({ stderrTerminal: { columns: 20, rows: 20 } })
    display.add({ label: '一二三四五六七八九十', status: 'running' })
    display.add({ label: 'a', detail: '一二三四五六七八九十', status: 'running' })
    display.add({ label: 'b\n\u{1B}[2Jc', status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    expect(screen()).toEqual(['⠖ 一二三四五六七八…', '⠖ a  一二三四五六…', '⠖ b c', ''])
  })

  it('比终端还高：放不下的合成一行', () => {
    const { display, screen } = setup({ stderrTerminal: { columns: 60, rows: 4 } })
    for (const label of ['a', 'b', 'c', 'd']) display.add({ label, status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    expect(screen()).toEqual(['⠖ a', '⠖ b', '⠖ 还有 2 项', ''])
  })

  it('终端交给别人期间不画，拿回来以后接着画', async () => {
    const { display, screen } = setup()
    display.add({ label: '拉取', status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    await display.pauseWhile(() => {
      expect(screen()).toEqual([''])
      vi.advanceTimersByTime(1000)
      expect(screen()).toEqual([''])
      return Promise.resolve()
    })
    vi.advanceTimersByTime(SHOWN)
    expect(screen().map((line) => still(line))).toEqual(['⠖ 拉取', ''])
  })

  it('被中断：马上清掉，以后也不再画，日志照写', () => {
    const { abort, display, screen } = setup()
    display.add({ label: '拉取', status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    abort.abort()
    expect(screen()).toEqual([''])
    display.add({ label: '再来', status: 'running' })
    vi.advanceTimersByTime(1000)
    display.write('收尾\n')
    expect(screen()).toEqual(['收尾', ''])
  })

  it.each<[title: string, overrides: Partial<Io>]>([
    ['stderr 没接着终端', { stderrTerminal: undefined }],
    ['由 agent 运行', { env: { CLAUDECODE: '1' } }],
    ['CI', { env: { CI: 'true' } }],
    ['TERM=dumb', { env: { TERM: 'dumb' } }],
  ])('%s：只写日志', (_, overrides) => {
    const { display, output } = setup(overrides)
    display.add({ label: '拉取', status: 'running' }).update({ status: 'ok' })
    vi.advanceTimersByTime(1000)
    display.write('一行日志\n')
    expect(output.written).toBe('一行日志\n')
  })

  it('NO_COLOR：照样显示，不上色', () => {
    const { display, output } = setup({ env: { NO_COLOR: '1' } })
    display.add({ label: '拉取', detail: '第一步', status: 'running' })
    vi.advanceTimersByTime(SHOWN)
    expect(output.written).toBe('⠖ 拉取  第一步\n')
  })
})

describe('经命令行运行', () => {
  const FILES = {
    'ruleo.config.ts': `
const later = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 300))
const command = (handler) => ({ description: 'x', run: async () => ({ run: handler }) })
const p = {
  name: 'p',
  apiVersion: 1,
  commands: {
    steps: command(async ({ progress, log }) => {
      const got = await progress('第一步', () => later('结果'))
      log.warn('留意这里')
      await progress('第二步', () => later())
      return { ok: true, text: got }
    }),
    counted: command(async ({ progress }) => {
      await progress('查版本', async (report) => {
        report(0, 8)
        await later()
        report(6, 8)
        await later()
      })
      return { ok: true }
    }),
    fails: command(({ progress }) => progress('第一步', async () => { await later(); throw new Error('炸了') })),
    handover: command(async ({ foreground, cwd, progress }) =>
      progress('第一步', async () => {
        await later()
        await foreground(process.execPath, ['-e', 'console.error("子进程")'], { cwd })
        return { ok: true }
      })),
    all: {
      description: 'x',
      multiple: true,
      subcommands: {
        good: command(() => ({ ok: true })),
        warned: command(({ log }) => { log.warn('小心'); return { ok: true } }),
        bad: command(() => ({ ok: false })),
        broken: command(() => { throw new Error('炸了') }),
        long: command(async ({ progress }) => {
          await progress('等着', () => later(), { waiting: true })
          await progress('在做', () => later())
          return { ok: true }
        }),
      },
    },
    parts: {
      description: 'x',
      multiple: true,
      subcommands: {
        counted: command(async ({ progress }) => {
          await progress('下载', async (report) => {
            report(1, 3)
            await later()
            report(29, 100)
            await later()
          })
          await later()
          return { ok: true }
        }),
        late: command(({ progress }) => {
          void progress('下载', async (report) => { await later(); report(2, 3); await later() })
          return { ok: false }
        }),
      },
    },
  },
}
export default { plugins: [p] }
`,
  }
  const runWatched = (argv: string[], options: RunCliOptions = {}): Promise<CliRun> =>
    runCli(argv, { cwd: project(FILES), stderrTerminal: SIZE, ...options })

  /** 依次出现过的画面，转圈统一成第一帧，连着一样的只留一个 */
  function framesOf(written: string): string[] {
    const ends = Array.from(
      written.matchAll(/\n|\u{1B}\[J|\u{1B}8/gu),
      (match) => match.index + match[0].length,
    )
    const frames = ends.map((end) =>
      screenOf(written.slice(0, end))
        .map((line) => still(line))
        .join('\n'),
    )
    return frames.filter((frame, index) => frame !== frames[index - 1])
  }

  it('一步一步的命令：每一步都看得到，最后只留下日志；有警告时状态行是 ⚠', async () => {
    const { stderr, stdout, exitCode } = await runWatched(['steps'])
    const frames = framesOf(stderr)
    expect(frames).toContain('⠖ 第一步\n')
    expect(frames).toContain('⚠ 留意这里\n⠖ 第二步\n')
    expect(screenOf(stderr)).toEqual(['⚠ 留意这里', ''])
    expect({ stdout, exitCode }).toEqual({ stdout: '⚠ steps（p）\n结果\n', exitCode: 0 })
  })

  it('报了做完几个的步骤：说明后面是进度条，做完清掉', async () => {
    const { stderr } = await runWatched(['counted'])
    expect(framesOf(stderr)).toEqual(
      expect.arrayContaining([
        '⠖ 查版本 ──────────────────── 0/8 0%\n',
        '⠖ 查版本 ━━━━━━━━━━━━━━━───── 6/8 75%\n',
      ]),
    )
    expect(screenOf(stderr)).toEqual([''])
  })

  it('失败：清掉正在做的那一步，报错前面有 !', async () => {
    const { stderr, exitCode } = await runWatched(['fails'])
    expect(framesOf(stderr)).toContain('⠖ 第一步\n')
    expect(screenOf(stderr)).toEqual([
      expect.stringMatching(/^! 插件「p」的 fails 出错了.*炸了$/u),
      '这是插件「p」出的错，请联系它的维护者。',
      '',
    ])
    expect(exitCode).toBe(2)
  })

  it('几条一起跑：每条一行，先完的先变成自己的结果', async () => {
    const { stderr, exitCode } = await runWatched(['all'])
    const frames = framesOf(stderr)
    const done = ['✓ all good', '⚠ all warned', '✗ all bad', '! all broken']
    expect(frames).toContain(['[all warned] ⚠ 小心', ...done, '· all long  等着', ''].join('\n'))
    expect(frames.some((frame) => frame.endsWith('⠖ all long  在做\n'))).toBe(true)
    expect(screenOf(stderr)).toEqual(['[all warned] ⚠ 小心', ''])
    expect(exitCode).toBe(2)
  })

  it('几条一起跑时，进度条写在那一条的说明里，做完就没有了；百分比和格数都向下取整', async () => {
    const { stderr } = await runWatched(['parts', 'counted'])
    expect(framesOf(stderr).filter((frame) => frame.startsWith('⠖'))).toEqual([
      '⠖ parts counted  下载 ━━━━━━────────────── 1/3 33%\n',
      '⠖ parts counted  下载 ━━━━━─────────────── 29/100 29%\n',
      '⠖ parts counted\n',
    ])
    expect(screenOf(stderr)).toEqual([''])
  })

  it('没等完的步骤后来又报进度、结束：已经有结果的那一行不会变回转圈', async () => {
    const { stderr } = await runWatched(['parts'])
    const frames = framesOf(stderr)
    expect(frames.some((frame) => frame.includes('✗ parts late'))).toBe(true)
    expect(frames.filter((frame) => frame.includes('⠖ parts late'))).toEqual([])
  })

  it('把终端交给子进程期间不画', async () => {
    const { stderr } = await runWatched(['handover'])
    expect(framesOf(stderr)).toContain('子进程\n')
    expect(screenOf(stderr)).toEqual(['子进程', ''])
  })

  it('没有人在看：stderr 里只有日志，警告写成文字', async () => {
    for (const options of [{ stderrTerminal: undefined }, { env: { CLAUDECODE: '1' } }]) {
      const { stderr } = await runWatched(['steps'], options)
      expect(stderr).toBe('警告：留意这里\n')
      expect(stripVTControlCharacters(stderr)).toBe(stderr)
    }
  })
})
