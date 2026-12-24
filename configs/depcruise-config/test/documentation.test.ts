/**
 * 文档站和 README 里手写的规则条数、分层表要和预设对得上。
 * 读的是包以外的文件，turbo 的缓存靠本包 turbo.json 里的 inputs 跟着失效。
 */

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import { ruleNames, defineConfig, describeConfig } from '../src/index.ts'

const REPOSITORY = path.resolve(import.meta.dirname, '../../..')
const README = 'configs/depcruise-config/README.md'

function read(file: string): string {
  return readFileSync(path.join(REPOSITORY, file), 'utf8')
}

/** 表格的一行拆成格子，去掉加粗 */
function cells(row: string): string[] {
  return row
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim().replaceAll('**', ''))
}

describe.each(['vue', 'react'] as const)('%s 预设的文档', (framework) => {
  const file = `docs/reference/depcheck/${framework}.md`
  const page = read(file)
  const count = ruleNames(framework).length

  it('预设页开头写的规则条数、分组表里的规则数加起来，都等于 ruleNames() 的条数', () => {
    const [, total] = /共 (\d+) 条/.exec(page) ?? []
    const [introduction = ''] = page.split('\n## ', 1)
    const groups = introduction
      .split('\n')
      .map((row) => Number(cells(row)[1]))
      .filter((size) => Number.isSafeInteger(size))
    const sum = groups.reduce((left, right) => left + right, 0)
    expect(
      { total: Number(total), groups: sum },
      `${file} 开头的「共 N 条」和分组表的规则数没跟上：这个预设现在有 ${count} 条规则（含要写选项才有的），加了或删了规则要改这两处，并在页面里写这条规则管什么、怎么改`,
    ).toEqual({ total: count, groups: count })
  })

  it('README 预设表里的规则条数等于 ruleNames() 的条数', () => {
    const row = read(README)
      .split('\n')
      .find((line) => line.startsWith(`| \`'${framework}'\``))
    const [, total] = /共 (\d+) 条规则/.exec(row ?? '') ?? []
    expect(Number(total), `${README} 的预设表里 ${framework} 的条数要改成 ${count}`).toBe(count)
  })

  it('预设页分层表的「放什么」一列和预设里每层的 description 一致', () => {
    const [, section = ''] = /\{#layers\}\n(.*?)\n## /s.exec(page) ?? []
    const documented = section
      .split('\n')
      .filter((row) => row.startsWith('| `'))
      .map((row) => cells(row))
      .map(([directories = '', description]) => [directories.replaceAll(/[`/]/g, ''), description])
    const { layers } = describeConfig(defineConfig({ framework }))!
    const described = layers.map((layer) => [
      layer.directories.map((directory) => directory.replace(/^src\//, '')).join('、'),
      layer.description,
    ])
    expect(
      Object.fromEntries(documented),
      `${file}#layers 的表和 src/frameworks/${framework}.ts 的 layers 对不上（目录或「放什么」）：两份都是手写的，改了一边就同步另一边`,
    ).toEqual(Object.fromEntries(described))
  })
})
