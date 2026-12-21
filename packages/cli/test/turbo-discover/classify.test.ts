/**
 * 一个脚本由多段命令组成、调用本包其他脚本、有人工判断时，怎么得出结论。
 */

import { it, expect, describe } from 'vitest'

import { classify, categoryOf } from './helpers.ts'

describe('多段命令按最严格的那段合并', () => {
  it('检查 + 构建 → 构建，产出取并集', async () => {
    const result = await classify('tsc --noEmit && vite build && tsdown -d types')
    expect(result.category).toBe('build')
    expect(result.outputs).toEqual(['dist/**', 'types/**'])
    // 只保留决定类别的依据
    expect(result.reasons).toHaveLength(2)
  })

  it('构建 + 看不出来 → 看不出来', async () => {
    expect(await categoryOf('vite build && node scripts/post.ts')).toBe('unknown')
  })

  it('有一段改源码 → 有副作用（即使其他段看不出来）', async () => {
    expect(await categoryOf('node gen.ts && prettier --write src')).toBe('side-effect')
  })

  it('调度入口和其他命令并列时，只看其他命令', async () => {
    expect(await categoryOf('turbo run build && vite preview')).toBe('persistent')
  })

  it('输出重定向到文件 → 看不出来', async () => {
    const result = await classify('depcruise src > report.txt')
    expect(result.category).toBe('unknown')
    expect(result.reasons.join(',')).toContain('report.txt')
  })
})

describe('调用本包其他脚本时展开', () => {
  it('pnpm xxx / pnpm run xxx / npm run xxx', async () => {
    for (const command of [
      'pnpm typecheck && vite build',
      'pnpm run typecheck && vite build',
      'npm run typecheck && vite build',
    ]) {
      const result = await classify(command, { scripts: { typecheck: 'tsc --noEmit' } })
      expect(result.category, command).toBe('build')
    }
  })

  it('被调用的脚本改源码，调用方也算有副作用，依据里写明调用链', async () => {
    const result = await classify('pnpm fmt && eslint .', {
      scripts: { fmt: 'prettier --write .' },
    })
    expect(result.category).toBe('side-effect')
    expect(result.reasons).toEqual([
      '`pnpm fmt`：调用本包的 fmt → `prettier --write .`：--write 会改源码',
    ])
  })

  it('调用时带了参数（pnpm build --watch）→ 看不出来：参数可能改变脚本做的事', async () => {
    for (const command of ['pnpm build --watch', 'pnpm run build -- --watch']) {
      const result = await classify(command, { scripts: { build: 'vite build' } })
      expect(result.category, command).toBe('unknown')
      expect(result.reasons.join(','), command).toContain('--watch')
    }
  })

  it('互相调用形成循环 → 看不出来', async () => {
    const result = await classify('pnpm b', { scripts: { b: 'pnpm task' } })
    expect(result.category).toBe('unknown')
    expect(result.reasons.join(',')).toContain('task → b → task')
  })

  it('不是本包脚本的 pnpm 命令：改依赖的算副作用，其他看不出来', async () => {
    expect(await categoryOf('pnpm install')).toBe('side-effect')
    expect(await categoryOf('pnpm whatever')).toBe('unknown')
  })
})

describe('不按命令判断的脚本', () => {
  it('包管理器的生命周期脚本不归 turbo 管', async () => {
    expect(await categoryOf('tsdown', { script: 'prepack' })).toBe('skip')
    expect(await categoryOf('lefthook install', { script: 'prepare' })).toBe('skip')
  })

  it('package.json 里的人工判断优先于命令', async () => {
    const result = await classify('node scripts/gen.ts', {
      scriptOverrides: { task: { category: 'build', outputs: ['generated/**'] } },
    })
    expect(result).toEqual({
      category: 'build',
      outputs: ['generated/**'],
      reasons: ['package.json 的 turboDiscover.scripts 里写了它'],
    })
    expect(await categoryOf('vite build', { scriptOverrides: { task: 'ignore' } })).toBe('skip')
  })

  it('tools 里的人工判断作用于这个工具的所有用法', async () => {
    const result = await classify('my-gen --out x && eslint .', {
      toolOverrides: { 'my-gen': 'side-effect' },
    })
    expect(result.category).toBe('side-effect')
  })

  it('原样转发的命令按被转发的工具判断，那个工具的设置也生效', async () => {
    expect(await categoryOf('ruleo i18n check')).toBe('check')
    const toolOverrides = { x18n: 'side-effect' as const }
    expect(await categoryOf('ruleo i18n check', { toolOverrides })).toBe('side-effect')
  })
})
