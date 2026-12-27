/**
 * 第 1 层：配置结构。不执行 hooks，只检查配置本身是否自洽，以及约定有没有被破坏：
 * - 入口能通过 lefthook validate，合并后的 job 顺序符合预期（顺序有含义，见 lefthook.yml 的注释）
 * - 规则目录（pre-commit/、commit-msg/、pre-push/）下每个文件都被入口引用；规则所在目录 = 它挂的 hook；
 *   每条规则的 job 名 = tag = 文件名，并写了 fail_text
 * - 规则里引用的文件都存在；每个规则脚本都有规则在用；README 的表格列出了每条规则
 * - 本仓库根目录的 lefthook.yml（使用方的写法）也能通过 lefthook validate
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import { dump, PKG_DIR, jobNames, TemporaryRepository } from './helpers.ts'

/** 规则按挂在哪个 hook 分目录，目录名就是 hook 名 */
const HOOKS = ['pre-commit', 'commit-msg', 'pre-push'] as const

interface Rule {
  hook: (typeof HOOKS)[number]
  name: string
  /** 相对包根目录的路径，如 src/pre-commit/oxlint.yml */
  file: string
}

const rules: Rule[] = HOOKS.flatMap((hook) =>
  readdirSync(path.join(PKG_DIR, 'src', hook))
    .filter((file) => file.endsWith('.yml'))
    .map((file) => {
      const name = file.replace(/\.yml$/, '')
      return { file: `src/${hook}/${file}`, hook, name }
    }),
)
const ruleFiles = rules.map((rule) => rule.file).toSorted(byText)

function byText(a: string, b: string): number {
  return a.localeCompare(b)
}

const readPackage = (file: string): string => readFileSync(path.join(PKG_DIR, file), 'utf8')

/** 被 `.` 导入的函数库，不是规则脚本 */
const LIBRARY_SCRIPTS = new Set(['commit-message', 'tool'])

function extendsOnly(file: string): string {
  return `extends:\n  - node_modules/@ruleo/lefthook-config/${file}\n`
}

describe('入口 lefthook.yml', () => {
  it('通过 lefthook validate', async () => {
    const repository = await TemporaryRepository.create()
    const result = await repository.lefthook('validate')
    expect(result.status, result.output).toBe(0)
  })

  it('合并后的 job 顺序符合预期', async () => {
    const config = await dump(
      await TemporaryRepository.create({ config: extendsOnly('lefthook.yml') }),
    )
    // pre-commit：便宜的只读检查在前；risky-paths 必须在会改暂存区的 oxlint / eslint / stylelint / format 之前；最慢的 typecheck 最后
    expect(jobNames(config, 'pre-commit')).toEqual([
      'conflict-markers',
      'forbidden-files',
      'secrets',
      'risky-paths',
      'lockfile',
      'oxlint',
      'eslint',
      'stylelint',
      'format',
      'typecheck',
    ])
    expect(config['pre-commit']?.piped).toBe(true)
    expect(jobNames(config, 'commit-msg')).toEqual([
      'conventional-commits',
      'commit-body',
      'commit-no-co-author',
    ])
    // 只查要推送的提交记录；完整检查交给 CI，不挂在 pre-push
    expect(jobNames(config, 'pre-push')).toEqual(['linear-history'])
  })

  it('只输出失败的 job（Git 客户端的弹窗只显示第一行，见 lefthook.yml 的注释）', async () => {
    const config = (await dump(
      await TemporaryRepository.create({ config: extendsOnly('lefthook.yml') }),
    )) as Record<string, unknown>
    expect(config.output).toEqual(['failure'])
  })

  it('引用了规则目录下的每个文件，且引用的文件都存在', () => {
    const referenced = readPackage('lefthook.yml')
      .split('\n')
      .flatMap(
        (line) =>
          /^\s+- node_modules\/@ruleo\/lefthook-config\/(?<file>src\/[\w-]+\/[\w-]+\.yml)$/.exec(
            line,
          )?.groups?.file ?? [],
      )
      .toSorted(byText)
    expect(referenced).toEqual(ruleFiles)
  })
})

describe('本仓库根目录的 lefthook.yml', () => {
  // 使用方的配置里写了只有部分字段的同名 job 时，lefthook 照常运行，只有 validate 报错：没人跑 validate 就一直发现不了
  it('通过 lefthook validate', async () => {
    const config = readFileSync(path.join(PKG_DIR, '../../lefthook.yml'), 'utf8')
    const repository = await TemporaryRepository.create({ config })
    const result = await repository.lefthook('validate')
    expect(
      result.status,
      `仓库根目录的 lefthook.yml 过不了 lefthook validate。关闭共享规则用 hook 级别的 exclude_tags，` +
        `不要写一个只有部分字段的同名 job 去覆盖它；自己加的 job 要有 run：\n${result.output}`,
    ).toBe(0)
  })
})

describe.each(rules)('规则 $file', ({ file, hook, name: rule }: Rule) => {
  it('只挂在所在目录对应的 hook 上，只有一个 job，名字和 tag 与文件名相同，写了 fail_text，引用的文件都存在', async () => {
    const config = await dump(await TemporaryRepository.create({ config: extendsOnly(file) }))
    const hooks = Object.entries(config).filter(([, value]) => value?.jobs?.length)
    expect(
      hooks.map(([key]) => key),
      '规则所在目录必须是它挂的 hook',
    ).toEqual([hook])
    const jobs = hooks.flatMap(([, value]) => value?.jobs ?? [])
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

  it('有端到端用例（docs/contributing/git-hooks.md 的约定：至少一个「拦下」和一个「放行」）', () => {
    expect(readPackage('test/e2e.test.ts'), `test/e2e.test.ts 里没有出现 '${rule}'`).toContain(
      `'${rule}'`,
    )
  })

  it('列在 README 的表格里', () => {
    expect(readPackage('README.md')).toContain(`| \`${rule}\``)
  })
})

describe('scripts/', () => {
  const scripts = readdirSync(path.join(PKG_DIR, 'src/scripts'))
    .map((file) => file.replace(/\.sh$/, ''))
    .filter((name) => !LIBRARY_SCRIPTS.has(name))

  it.each(scripts)('%s.sh 有规则在用', (name: string) => {
    expect(ruleFiles.some((file) => readPackage(file).includes(`scripts/${name}.sh`))).toBe(true)
  })
})
