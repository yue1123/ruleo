/**
 * 第 1 层：配置结构。不执行 hooks，只检查配置本身是否自洽，以及约定有没有被破坏：
 * - 入口能通过 lefthook validate，合并后的 job 顺序符合预期（顺序有含义，见 lefthook.yml 的注释）
 * - rules/ 下每个文件都被入口引用；每条规则的 job 名 = tag = 文件名，并写了 fail_text
 * - 规则里引用的文件都存在；每个规则脚本都有规则在用；README 的表格列出了每条规则
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { dump, jobNames, PKG_DIR, TempRepo } from './helpers.ts'

const ruleFiles = readdirSync(path.join(PKG_DIR, 'rules'))
  .filter((file) => file.endsWith('.yml'))
  .map((file) => file.replace(/\.yml$/, ''))
  .toSorted(byText)

function byText(a: string, b: string): number {
  return a.localeCompare(b)
}

const readPkg = (file: string): string => readFileSync(path.join(PKG_DIR, file), 'utf8')

/** 被 `.` 导入的函数库，不是规则脚本 */
const LIBRARY_SCRIPTS = new Set(['commit-message', 'tool'])

const extendsOnly = (file: string): string =>
  `extends:\n  - node_modules/@ruleo/lefthook-config/${file}\n`

describe('入口 lefthook.yml', () => {
  it('通过 lefthook validate', async () => {
    const repo = await TempRepo.create()
    const result = await repo.lefthook('validate')
    expect(result.status, result.output).toBe(0)
  })

  it('合并后的 job 顺序符合预期', async () => {
    const config = await dump(await TempRepo.create({ config: extendsOnly('lefthook.yml') }))
    // pre-commit：便宜的只读检查在前；risky-changes 必须在会改暂存区的 oxlint / eslint / format 之前
    expect(jobNames(config, 'pre-commit')).toEqual([
      'forbidden-files',
      'secrets',
      'no-only-tests',
      'risky-changes',
      'risky-paths',
      'lockfile',
      'oxlint',
      'eslint',
      'format',
    ])
    expect(config['pre-commit']?.piped).toBe(true)
    expect(jobNames(config, 'commit-msg')).toEqual([
      'conventional-commits',
      'commit-body',
      'commit-no-co-author',
    ])
    expect(jobNames(config, 'pre-push')).toEqual(['verify'])
  })

  it('只输出失败的 job（Git 客户端的弹窗只显示第一行，见 lefthook.yml 的注释）', async () => {
    const config = (await dump(
      await TempRepo.create({ config: extendsOnly('lefthook.yml') }),
    )) as Record<string, unknown>
    expect(config.output).toEqual(['failure'])
  })

  it('引用了 rules/ 下的每个文件，且引用的文件都存在', () => {
    const referenced = readPkg('lefthook.yml')
      .split('\n')
      .flatMap(
        (line) =>
          /^\s+- node_modules\/@ruleo\/lefthook-config\/rules\/(?<name>[\w-]+)\.yml$/.exec(line)
            ?.groups?.name ?? [],
      )
      .toSorted(byText)
    expect(referenced).toEqual(ruleFiles)
  })
})

describe.each(ruleFiles)('规则 %s', (rule) => {
  it('只有一个 job，名字和 tag 与文件名相同，写了 fail_text，引用的文件都存在', async () => {
    const config = await dump(await TempRepo.create({ config: extendsOnly(`rules/${rule}.yml`) }))
    const jobs = Object.values(config).flatMap((hook) => hook?.jobs ?? [])
    expect(jobs).toHaveLength(1)
    const [job] = jobs
    expect(job?.name).toBe(rule)
    expect(job?.tags).toContain(rule)
    expect(job?.fail_text, '失败时告诉 agent 下一步怎么修').toBeTruthy()
    const prefix = 'node_modules/@ruleo/lefthook-config/'
    const referencedFiles = (job?.run.split(/\s+/) ?? []).filter((word) => word.startsWith(prefix))
    const missing = referencedFiles.filter(
      (file) => !existsSync(path.join(PKG_DIR, file.slice(prefix.length))),
    )
    expect(missing).toEqual([])
  })

  it('有端到端用例（CLAUDE.md 约定：至少一个「拦下」和一个「放行」）', () => {
    expect(readPkg('test/e2e.test.ts'), `test/e2e.test.ts 里没有出现 '${rule}'`).toContain(
      `'${rule}'`,
    )
  })

  it('列在 README 的表格里', () => {
    expect(readPkg('README.md')).toContain(`| \`${rule}\``)
  })
})

describe('scripts/', () => {
  const scripts = readdirSync(path.join(PKG_DIR, 'scripts'))
    .map((file) => file.replace(/\.sh$/, ''))
    .filter((name) => !LIBRARY_SCRIPTS.has(name))

  it.each(scripts)('%s.sh 有规则在用', (name) => {
    expect(
      ruleFiles.some((rule) => readPkg(`rules/${rule}.yml`).includes(`scripts/${name}.sh`)),
    ).toBe(true)
  })
})
