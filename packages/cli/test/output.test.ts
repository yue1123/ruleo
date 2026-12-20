/** 输出阶段的纯函数：给一组执行结果，看要写出什么、退出码是几 */

import { styleText } from 'node:util'
import { it, expect, describe } from 'vitest'

import type { Outcome } from '../src/core/run/outcome.ts'
import type { GlobalFlags } from '../src/core/reserved.ts'
import type { RegisteredCommand } from '../src/core/registry/create.ts'

import { cliError } from '../src/core/errors.ts'
import { renderHelp } from '../src/core/output/help.ts'
import { renderError } from '../src/core/output/error.ts'
import { exitCodeOf } from '../src/core/output/exit-code.ts'
import { renderOutcomes } from '../src/core/output/render.ts'
import { createRegistry } from '../src/core/registry/create.ts'

const COMMAND: RegisteredCommand = {
  name: 'check',
  aliases: [],
  plugin: 'check',
  description: '检查',
  args: {},
  subcommands: new Map(),
  isBuiltin: true,
  multiple: true,
  defaultSubcommand: undefined,
}
const FLAGS: GlobalFlags = { help: false, json: false, patch: false, debug: false }

const passed: Outcome = {
  name: 'check a',
  plugin: 'p',
  status: 'ok',
  durationMs: 1.4,
  result: { ok: true, text: '报告正文\n\n', patch: 'patch-a\n' },
}
const found: Outcome = {
  name: 'check b',
  plugin: 'p',
  status: 'issues',
  durationMs: 2.6,
  result: {
    ok: false,
    issues: [{ message: '只有说明' }, { message: '带位置', file: 'a.ts' }],
    patch: 'patch-b\n',
  },
}
const crashed: Outcome = {
  name: 'check c',
  plugin: 'q',
  status: 'error',
  durationMs: 3,
  error: cliError('PLUGIN_CRASHED', '第一行是改法\n第二行是细节'),
}

/** 把终端交给了子进程的命令：退出码由它给 */
const handedOver: Outcome = {
  name: 'run',
  plugin: 'run',
  status: 'issues',
  durationMs: 5,
  result: { ok: false, exitCode: 7 },
}

describe('退出码', () => {
  it.each([
    [[], 0],
    [[passed], 0],
    [[passed, found], 1],
    // 出错比发现问题优先
    [[found, crashed, passed], 2],
    // 设了 exitCode 就用它，不按 ok 算
    [[handedOver], 7],
    [[{ ...handedOver, status: 'ok', result: { ok: true, exitCode: 0 } } satisfies Outcome], 0],
  ])('%#', (outcomes, expected) => {
    expect(exitCodeOf(outcomes)).toBe(expected)
  })
})

describe('通过但打过警告', () => {
  const warned: Outcome = { ...passed, hasWarnings: true }

  it('状态行是 ⚠，退出码照样是 0；发现了问题、出错的不受影响', () => {
    const { stdout, exitCode } = renderOutcomes(COMMAND, [warned], FLAGS)
    expect({ stdout, exitCode }).toEqual({ stdout: '⚠ check a（p）\n报告正文\n', exitCode: 0 })
    expect(renderOutcomes(COMMAND, [{ ...found, hasWarnings: true }], FLAGS).stdout).toMatch(/^✗ /u)
  })

  it('--json 不变：还是 ok', () => {
    const json = { ...FLAGS, json: true }
    expect(renderOutcomes(COMMAND, [warned], json)).toEqual(renderOutcomes(COMMAND, [passed], json))
  })
})

describe('三种输出', () => {
  it('文字：每项一行状态，问题缩进列出，正文去掉末尾的空行，出错的项带上报错', () => {
    expect(renderOutcomes(COMMAND, [passed, found, crashed], FLAGS)).toEqual({
      stdout:
        '✓ check a（p）\n报告正文\n' +
        '✗ check b（p）\n  - 只有说明\n  - a.ts  带位置\n' +
        '! check c（q）出错了\n  第一行是改法\n  第二行是细节\n',
      stderr: '',
      exitCode: 2,
    })
  })

  it('文字：正文分了段（中间有空行）的，和下一项之间也空一行；最后一项后面不加', () => {
    const sectioned = (name: string): Outcome => ({
      name,
      plugin: 'p',
      status: 'ok',
      durationMs: 1,
      result: { ok: true, text: '\n  第一段\n\n  第二段\n' },
    })
    expect(
      renderOutcomes(COMMAND, [sectioned('info a'), passed, sectioned('info b')], FLAGS).stdout,
    ).toBe(
      '✓ info a（p）\n\n  第一段\n\n  第二段\n' +
        '\n' +
        // 只有一段的正文照旧紧挨着下一项
        '✓ check a（p）\n报告正文\n' +
        '✓ info b（p）\n\n  第一段\n\n  第二段\n',
    )
  })

  it('文字上色：只动状态行（✓ 绿、✗ 和 ! 红，名字加粗，来源变暗），问题和正文原样', () => {
    const raw = { validateStream: false }
    const source = (name: string, plugin: string): string =>
      `${styleText('bold', name, raw)}${styleText('dim', `（${plugin}）`, raw)}`
    expect(
      renderOutcomes(COMMAND, [passed, found, crashed], FLAGS, { isColored: true }).stdout,
    ).toBe(
      `${styleText('green', '✓', raw)} ${source('check a', 'p')}\n报告正文\n` +
        `${styleText('red', '✗', raw)} ${source('check b', 'p')}\n  - 只有说明\n  - a.ts  带位置\n` +
        `${styleText('red', '!', raw)} ${source('check c', 'q')}出错了\n  第一行是改法\n  第二行是细节\n`,
    )
  })

  it('--json 和 --patch 从不上色', () => {
    for (const flags of [
      { ...FLAGS, json: true },
      { ...FLAGS, patch: true },
    ]) {
      expect(renderOutcomes(COMMAND, [passed, found, crashed], flags, { isColored: true })).toEqual(
        renderOutcomes(COMMAND, [passed, found, crashed], flags),
      )
    }
  })

  it('文字：设了 exitCode 时没有状态行，只有正文', () => {
    expect(renderOutcomes(COMMAND, [handedOver], FLAGS)).toEqual({
      stdout: '',
      stderr: '',
      exitCode: 7,
    })
    const withText = { ...handedOver, result: { ok: false, exitCode: 7, text: '正文\n' } }
    expect(renderOutcomes(COMMAND, [withText], FLAGS).stdout).toBe('正文\n')
  })

  it('--json：每项带状态和耗时，出错的项带 error', () => {
    const { stdout, stderr } = renderOutcomes(COMMAND, [passed, crashed], { ...FLAGS, json: true })
    expect(stderr).toBe('')
    expect(JSON.parse(stdout)).toEqual({
      ok: false,
      items: [
        {
          name: 'check a',
          plugin: 'p',
          status: 'ok',
          durationMs: 1,
          ok: true,
          text: '报告正文\n\n',
          patch: 'patch-a\n',
        },
        {
          name: 'check c',
          plugin: 'q',
          status: 'error',
          durationMs: 3,
          ok: false,
          error: { code: 'PLUGIN_CRASHED', kind: 'plugin', message: '第一行是改法\n第二行是细节' },
        },
      ],
    })
  })

  it('--json：只取结果里约定的字段，多返回的盖不掉内核给的名字和状态', () => {
    const result = { ok: true, name: '别的名字', status: '完成', durationMs: 'x', extra: 1 }
    const { stdout } = renderOutcomes(COMMAND, [{ ...passed, result }], { ...FLAGS, json: true })
    expect((JSON.parse(stdout) as { items: unknown[] }).items).toEqual([
      { name: 'check a', plugin: 'p', status: 'ok', durationMs: 1, ok: true },
    ])
  })

  it('--debug：出错的那一项带上原因和堆栈，三种输出都有；没开时没有', () => {
    const failed: Outcome = {
      ...crashed,
      error: cliError('PLUGIN_CRASHED', '改法', { cause: new Error('真正的原因') }),
    }
    const render = (flags: Partial<GlobalFlags>, isDebug: boolean) =>
      renderOutcomes(COMMAND, [failed, passed], { ...FLAGS, ...flags }, { isDebug })
    const detail = '原因：\nError: 真正的原因\n    at '

    expect(render({}, true).stdout.replaceAll(/^ {2}/gmu, '')).toContain(detail)
    expect(render({ patch: true }, true).stderr).toContain(detail)
    const { items } = JSON.parse(render({ json: true }, true).stdout) as {
      items: { error?: { detail?: string } }[]
    }
    expect(items[0]?.error?.detail).toContain(detail)

    for (const flags of [{}, { patch: true }, { json: true }]) {
      const { stdout, stderr } = render(flags, false)
      expect(stdout + stderr).not.toContain('真正的原因')
    }
  })

  it('--patch：都没有补丁时 stdout 还是空的，在 stderr 说明是哪几条；有一条给了就不说', () => {
    const without = (name: string): Outcome => ({ ...passed, name, result: { ok: true } })
    expect(
      renderOutcomes(COMMAND, [without('check a'), without('check b')], { ...FLAGS, patch: true }),
    ).toEqual({
      stdout: '',
      stderr:
        'check a、check b 这次没有给出补丁：没有能直接应用的改法，或者不支持 --patch（不是每个命令都支持）。\n',
      exitCode: 0,
    })
    expect(
      renderOutcomes(COMMAND, [without('check a'), passed], { ...FLAGS, patch: true }).stderr,
    ).toBe('')
  })

  it('--patch：stdout 只有 patch，出错的项写到 stderr', () => {
    expect(renderOutcomes(COMMAND, [passed, crashed, found], { ...FLAGS, patch: true })).toEqual({
      stdout: 'patch-a\npatch-b\n',
      stderr: '第一行是改法\n第二行是细节\n',
      exitCode: 2,
    })
  })
})

describe('帮助里的子命令', () => {
  const load = (): Promise<unknown> => Promise.resolve({ run: () => ({ ok: true }) })
  const registry = createRegistry([
    {
      name: 'ai',
      apiVersion: 1,
      commands: {
        ai: {
          description: 'AI 配置',
          default: 'status',
          subcommands: {
            pull: {
              description: '拉取',
              args: { options: { force: { type: 'boolean', description: '强制' } } },
              run: load,
            },
            status: { description: '状态', run: load },
          },
        },
        tool: { description: '工具', subcommands: { a: { description: 'A', run: load } } },
        scan: {
          description: '扫描',
          multiple: true,
          args: { options: { changed: { type: 'boolean', description: '只看改动' } } },
          subcommands: { css: { description: 'CSS', run: load } },
        },
      },
    },
    {
      name: 'team',
      apiVersion: 1,
      subcommands: { scan: { i18n: { description: '文案', run: load } } },
    },
  ])
  const ai = registry.commands.get('ai')
  const help = (options: Partial<Parameters<typeof renderHelp>[1]>): string =>
    renderHelp(registry, { command: undefined, json: false, ...options })

  it('概览里子命令缩进列在命令下面，写全名、标出插件', () => {
    expect(help({})).toContain('pnpm ruleo <命令> <子命令> --help 查看子命令的。')
    expect(help({})).toContain(
      [
        '  ai                  AI 配置（ai）',
        '    ai pull           拉取（ai）',
        '    ai status         状态（ai）',
      ].join('\n'),
    )
  })

  it('命令的帮助列出子命令；有默认的子命令时子命令可以不写', () => {
    expect(help({ command: ai })).toBe(
      [
        '用法：pnpm ruleo ai [子命令] [参数] [--json] [--patch] [--debug]',
        '',
        'AI 配置（ai）',
        '',
        '子命令（不写时执行 status）：',
        '  pull                拉取',
        '  status              状态',
        '',
        '运行 pnpm ruleo ai <子命令> --help 查看子命令的参数。',
        '',
      ].join('\n'),
    )
    expect(help({ command: registry.commands.get('tool') })).toContain(
      '用法：pnpm ruleo tool <子命令> [参数]',
    )
  })

  it('一次可以执行几条的：命令的帮助带上共用的参数，别的插件加进来的子命令标出来源', () => {
    expect(help({ command: registry.commands.get('scan') })).toBe(
      [
        '用法：pnpm ruleo scan [子命令...] [--changed] [--json] [--patch] [--debug]',
        '',
        '扫描（ai）',
        '',
        '参数：',
        '  --changed           只看改动',
        '',
        '子命令（不写时全部执行，可以写几条）：',
        '  css                 CSS',
        '  i18n                文案（team）',
        '',
        '运行 pnpm ruleo scan <子命令> --help 查看子命令的参数。',
        '',
      ].join('\n'),
    )
  })

  it('一次可以执行几条的：子命令的帮助里是命令上共用的参数', () => {
    const command = registry.commands.get('scan')
    expect(help({ command, subcommand: command?.subcommands?.get('i18n') })).toBe(
      [
        '用法：pnpm ruleo scan i18n [--changed] [--json] [--patch] [--debug]',
        '',
        '文案（team）',
        '',
        '参数：',
        '  --changed           只看改动',
        '',
      ].join('\n'),
    )
  })

  it('子命令的帮助按它自己的声明列参数', () => {
    const text = help({ command: ai, subcommand: ai?.subcommands?.get('pull') })
    expect(text).toContain(
      '用法：pnpm ruleo ai pull [--force] [--json] [--patch] [--debug]\n\n拉取（ai）',
    )
    expect(text).toContain('  --force             强制')
  })

  it('--json 里 name 是全名「命令 子命令」', () => {
    const outcome: Outcome = {
      name: 'ai pull',
      plugin: 'ai',
      status: 'ok',
      durationMs: 1,
      result: { ok: true },
    }
    const { stdout } = renderOutcomes(COMMAND, [outcome], { ...FLAGS, json: true })
    expect(JSON.parse(stdout)).toMatchObject({ items: [{ name: 'ai pull', plugin: 'ai' }] })
  })
})

describe('帮助里的别名', () => {
  const load = (): Promise<unknown> => Promise.resolve({ run: () => ({ ok: true }) })
  const registry = createRegistry([
    {
      name: 'gen',
      apiVersion: 1,
      commands: {
        generate: {
          description: '生成',
          aliases: ['g'],
          default: 'list',
          subcommands: {
            list: { description: '列出', aliases: ['ls'], run: load },
            new: { description: '新建', run: load },
          },
        },
      },
    },
  ])
  const command = registry.commands.get('generate')

  it('概览和子命令列表里跟在名字后面，命令的帮助里单独一行', () => {
    expect(renderHelp(registry, { command: undefined, json: false })).toContain(
      [
        '  generate, g         生成（gen）',
        '    generate list, ls  列出（gen）',
        '    generate new      新建（gen）',
      ].join('\n'),
    )
    const text = renderHelp(registry, { command, json: false })
    expect(text).toContain('生成（gen）\n别名：g\n')
    expect(text).toContain('  list, ls            列出\n  new                 新建\n')
  })

  it('--json：有别名时才有 aliases', () => {
    const { commands } = JSON.parse(renderHelp(registry, { command, json: true })) as {
      commands: Record<string, unknown>[]
    }
    expect(commands[0]).toMatchObject({
      name: 'generate',
      aliases: ['g'],
      subcommands: [{ name: 'generate list', aliases: ['ls'] }, { name: 'generate new' }],
    })
    expect(commands[0]?.subcommands).not.toContainEqual(
      expect.objectContaining({ name: 'generate new', aliases: expect.anything() as unknown }),
    )
  })
})

describe('报错', () => {
  it('内核自己的报错只有 message；其他异常是 CLI 的问题，带堆栈', () => {
    const known = renderError(cliError('UNKNOWN_COMMAND', '改法'), { json: false, debug: false })
    expect(known).toEqual({ stdout: '', stderr: '改法\n', exitCode: 2 })

    const unknown = renderError(new TypeError('内核写错了'), { json: true, debug: false })
    expect(JSON.parse(unknown.stdout)).toMatchObject({
      ok: false,
      error: {
        code: 'INTERNAL',
        kind: 'internal',
        message: expect.stringContaining('TypeError: 内核写错了\n    at ') as string,
      },
    })
  })

  it('--debug 沿着 cause 把每一层的堆栈都打出来', () => {
    const root = new Error('最里面的原因')
    const middle = new Error('中间', { cause: root })
    const error = cliError('PLUGIN_CRASHED', '改法', { cause: middle })
    const { stderr } = renderError(error, { json: false, debug: true })
    expect(stderr.startsWith('改法\n\n堆栈：\nCliError: 改法\n')).toBe(true)
    expect(stderr).toContain('\n原因：\nError: 中间\n')
    expect(stderr).toContain('\n原因：\nError: 最里面的原因\n')
  })
})
