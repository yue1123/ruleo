/**
 * 第 2 层：脚本。不经过 lefthook，直接运行 scripts/ 下的脚本，用表格覆盖每条规则的判定边界。
 * 另外对所有脚本做静态检查：语法、LF 换行、只用 POSIX sh 的写法、变量紧挨中文时加花括号。
 */

import path from 'node:path'
import { expect, describe } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { symlink, readFile } from 'node:fs/promises'

import {
  it,
  PKG_DIR,
  NO_HOOKS,
  outputOf,
  statusOf,
  firstLine,
  AGENT_ENV,
  AGENT_VARIABLES,
  checkedPackages,
  createWorkspace,
  TemporaryRepository,
} from './helpers.ts'

const SCRIPTS_DIR = path.join(PKG_DIR, 'src/scripts')
const scripts = readdirSync(SCRIPTS_DIR).filter((file) => file.endsWith('.sh'))

describe('静态检查', () => {
  it.each(scripts)('%s', async (file) => {
    const source = readFileSync(path.join(SCRIPTS_DIR, file), 'utf8')
    expect(source, String.raw`LF 换行（CRLF 在 sh 里会报 $'\r': command not found）`).not.toContain(
      '\r',
    )
    // UTF-8 locale 下，macOS 自带的 bash 3.2 会把紧挨变量的中文字符当成变量名的一部分：要写 ${var}，
    expect(source, '变量紧挨非 ASCII 字符时要加花括号').not.toMatch(
      /\$[A-Za-z_]\w*[^\u{0}-\u{7F}]/u,
    )
    expect(source, '只用 POSIX sh：不用 bash 的 [[ ]]、数组、function 关键字').not.toMatch(
      /\[\[\s|^\s*\w+=\(|^\s*function\s/m,
    )
    const repository = await TemporaryRepository.create({ git: false })
    const result = await repository.run('sh', ['-n', path.join(SCRIPTS_DIR, file)])
    expect(result.status, result.output).toBe(0)
  })
})

describe('commit-msg 脚本', () => {
  /** git 写进 revert 提交正文的完整哈希 */
  const REVERTED = '1a2b3c4d'.repeat(5)
  const scissors = '# ------------------------ >8 ------------------------'
  // expected：[conventional-commits, commit-no-co-author] 的退出码
  it.each([
    { expected: [0, 0], message: 'feat(web): 新增用户列表页\n' },
    { expected: [0, 0], message: 'feat(api)!: 删除旧接口\n' },
    { expected: [0, 0], message: '\nfix: a\n# Please enter the commit message\n#\n' },
    { expected: [0, 0], message: 'fix: a\n\n多行正文\n第二行\n' },
    { expected: [1, 0], message: 'feature: x\n' },
    { expected: [1, 0], message: 'Fix: 大写的 type\n' },
    { expected: [1, 0], message: 'fix:没有空格\n' },
    { expected: [0, 1], message: 'fix: a\n\nCo-Authored-By: X <x@example.com>\n' },
    { expected: [0, 1], message: 'fix: a\n\nco-authored-by: X <x@example.com>\n' },
    // git commit --fixup / --squash：标题是 git 照抄的目标提交标题（可能不规范、可能嵌套），不检查
    { expected: [0, 0], message: 'fixup! feat: a\n' },
    { expected: [0, 0], message: 'squash! fixup! 不规范的旧提交\n' },
    // amend! 的正文是替换目标提交的新信息：检查它的标题
    { expected: [0, 0], message: 'amend! 不规范的旧提交\n\nfix: 新标题\n' },
    { expected: [1, 0], message: 'amend! feat: a\n\n新标题不规范\n' },
    { expected: [1, 0], message: 'fixup!没有空格\n' },
    { expected: [1, 0], message: 'Fixup! 大写\n' },
    // git revert 生成的提交（有冲突、解决后 --continue 时才触发 commit-msg）：标题是 git 写的，不检查
    { expected: [0, 0], message: `Revert "feat: a"\n\nThis reverts commit ${REVERTED}.\n` },
    { expected: [0, 0], message: `Reapply "feat: a"\n\nThis reverts commit ${REVERTED}.\n` },
    // 只是标题写成 Revert 开头、没有 git 写的那一行：照常检查
    { expected: [1, 0], message: 'Revert "feat: a"\n' },
    { expected: [1, 0], message: `Revert 某个功能\n\nThis reverts commit ${REVERTED}.\n` },
    // git commit -v：剪刀线之后的 diff 不算提交信息
    {
      expected: [0, 0],
      message: `fix: a\n${scissors}\ndiff --git a/x b/x\n+Co-Authored-By: in diff\n`,
    },
  ])('$message', async ({ expected, message }) => {
    const repository = await TemporaryRepository.create({ git: false })
    await repository.write('MSG', message)
    const actual = await Promise.all(
      ['conventional-commits', 'commit-no-co-author'].map((name) =>
        statusOf(repository.script(name, ['MSG'])),
      ),
    )
    expect(actual).toEqual(expected)
  })
})

describe('commit-body', () => {
  /** git 写进 revert 提交正文的完整哈希 */
  const SHA = '1a2b3c4d'.repeat(5)
  const items = (count: number): string =>
    Array.from({ length: count }, (_, index) => `- 改动 ${index + 1}`).join('\n')
  it.each([
    { message: 'fix: 只有标题\n', status: 0 },
    { message: 'feat: 列表\n\n- 新增 A\n- 修改 B\n', status: 0 },
    { message: 'feat: 星号列表\n\n* 新增 A\n', status: 0 },
    { message: `feat: 刚好 5 条\n\n${items(5)}\n`, status: 0 },
    { message: `feat: 6 条\n\n${items(6)}\n`, status: 1 },
    { message: 'fix: 标题\n紧跟正文没有空行\n', status: 1 },
    { message: 'fix: 大段说明\n\n这次改动是因为之前的实现有问题，所以重写了。\n', status: 1 },
    { message: 'feat: 列表前加总结\n\n主要改动：\n- 新增 A\n', status: 1 },
    { message: 'feat: 嵌套列表\n\n- 新增 A\n  - 细节\n', status: 1 },
    { message: 'feat: 空列表项\n\n- \n', status: 1 },
    { message: 'feat: 列表之间有空行\n\n- 新增 A\n\n- 新增 B\n', status: 0 },
    { message: '\n\nfeat: 开头有空行\n\n- 新增 A\n# 注释\n', status: 0 },
    { message: 'fix: 带签名\n\nSigned-off-by: X <x@example.com>\n', status: 0 },
    // Conventional Commits 的 BREAKING CHANGE footer（只认大写，与规范一致），不算列表的条数
    { message: 'feat!: x\n\n- 删除 A\n\nBREAKING CHANGE: 改用 B\n', status: 0 },
    { message: 'feat!: x\n\nBREAKING-CHANGE: 改用 B\n', status: 0 },
    { message: `feat!: x\n\n${items(5)}\n\nBREAKING CHANGE: 改用 B\n`, status: 0 },
    { message: 'feat!: x\n\nbreaking change: 小写不算\n', status: 1 },
    // git commit --fixup / --squash：去掉 git 照抄的标题，剩下的（amend! 的新信息、squash! 附加的说明）按一条提交信息检查
    { message: 'fixup! feat: a\n', status: 0 },
    { message: 'amend! feat: a\n\nfeat: 新标题\n\n- 新增 A\n', status: 0 },
    { message: 'amend! feat: a\n\nfeat: 新标题\n\n这次改动的背景是……\n', status: 1 },
    { message: 'squash! feat: a\n\n- 补充 B\n', status: 0 },
    // git revert 生成的提交：git 写的「This reverts commit …」不算正文（还原 merge 提交时是两行），另加的说明照样按列表检查
    { message: `Revert "feat: a"\n\nThis reverts commit ${SHA}.\n`, status: 0 },
    {
      message: `Revert "Merge branch 'topic'"\n\nThis reverts commit ${SHA}, reversing\nchanges made to ${SHA}.\n`,
      status: 0,
    },
    {
      message: `Revert "feat: a"\n\nThis reverts commit ${SHA}.\n\n- 线上报错，先撤回\n`,
      status: 0,
    },
    {
      message: `Revert "feat: a"\n\nThis reverts commit ${SHA}.\n\n因为线上报错所以撤回。\n`,
      status: 1,
    },
    // 不是 git revert 生成的提交里写这一行：算正文
    { message: `feat: a\n\nThis reverts commit ${SHA}.\n`, status: 1 },
    // 署名行由 commit-no-co-author 负责，这里不重复报（否则 Git 客户端弹窗的第一行可能是 commit-body 的报错）
    { message: 'fix: 带署名\n\n- 改动\n\nCo-Authored-By: X <x@example.com>\n', status: 0 },
  ])('$message → $status', async ({ message, status }) => {
    const repository = await TemporaryRepository.create({ git: false })
    await repository.write('MSG', message)
    const result = await repository.script('commit-body', ['MSG'])
    expect(result.status, result.output).toBe(status)
  })

  it('失败时指出不是列表的行', async () => {
    const repository = await TemporaryRepository.create({ git: false })
    await repository.write('MSG', 'fix: a\n\n第一段说明\n- 新增 A\n')
    const output = await outputOf(repository.script('commit-body', ['MSG']))
    expect(output).toContain('  第一段说明')
    expect(output).not.toContain('新增 A')
  })
})

describe('risky-paths', () => {
  async function baseRepository(): Promise<TemporaryRepository> {
    const repository = await TemporaryRepository.create()
    await repository.write('tsconfig.json', '{}\n')
    await repository.stage('tsconfig.json')
    await repository.commit('chore: base', NO_HOOKS)
    return repository
  }

  /** 暂存一处关键路径的改动 */
  async function stageConfig(
    repository: TemporaryRepository,
    content = '{ "a": 1 }\n',
  ): Promise<void> {
    await repository.write('tsconfig.json', content)
    await repository.stage('tsconfig.json')
  }

  it('传进来的每个文件都是关键路径（已被 lefthook 的 glob 筛过）；没有文件时通过', async () => {
    const repository = await baseRepository()
    await stageConfig(repository)
    const result = await repository.script('risky-paths', ['check', 'tsconfig.json'], AGENT_ENV)
    expect(result.status).toBe(1)
    expect(result.output).toContain('  tsconfig.json（+1 -1）')
    expect(await statusOf(repository.script('risky-paths', ['check'], AGENT_ENV))).toBe(0)
  })

  it.each([
    ...AGENT_VARIABLES.map((name) => ({ env: { [name]: '1' }, label: name, status: 1 })),
    { env: { LEFTHOOK_AGENT: '1' }, label: 'LEFTHOOK_AGENT=1', status: 1 },
    {
      env: {
        ...Object.fromEntries(AGENT_VARIABLES.map((name) => [name, '1'])),
        LEFTHOOK_AGENT: '0',
      },
      label: 'LEFTHOOK_AGENT=0 覆盖自动识别',
      status: 0,
    },
    { env: {}, label: '都没有（人）', status: 0 },
    {
      env: { CURSOR_TRACE_ID: 'x', TERM_PROGRAM: 'vscode', ANTIGRAVITY_CLI_ALIAS: 'agy' },
      label: '只有编辑器的变量（人在它的终端里）',
      status: 0,
    },
  ])('识别 agent：$label → $status', async ({ env, status }) => {
    const repository = await baseRepository()
    await stageConfig(repository)
    expect(await statusOf(repository.script('risky-paths', ['check', 'tsconfig.json'], env))).toBe(
      status,
    )
  })

  it('测试里清掉的 agent 标识和脚本认的是同一份', async () => {
    const script = await readFile(path.join(SCRIPTS_DIR, 'risky-paths.sh'), 'utf8')
    const [condition = ''] = /^ *\[ -n "\$\{AI_AGENT:-\}.*$/m.exec(script) ?? []
    const names = Array.from(condition.matchAll(/\$\{(\w+):-\}/g), ([, name]) => name)
    expect(names).toEqual(AGENT_VARIABLES)
  })

  it('报错第一行带上文件名，超过 3 个只写前 3 个和总数', async () => {
    const repository = await baseRepository()
    await stageConfig(repository)
    const one = await repository.script('risky-paths', ['check', 'tsconfig.json'], AGENT_ENV)
    expect(firstLine(one)).toBe('本次更改了以下关键配置，需要人工确认：tsconfig.json')
    const many = await repository.script('risky-paths', ['check', 'a', 'b', 'c', 'd'], AGENT_ENV)
    expect(firstLine(many)).toBe('本次更改了以下关键配置，需要人工确认：a、b、c 等 4 个文件')
  })

  it('approve 先列出被拦下的文件，再列出暂存区的全部改动；没被拦过时只列全部改动', async () => {
    const repository = await baseRepository()
    await repository.write('README.md', 'a\n')
    await repository.stage('README.md')
    expect(await outputOf(repository.script('risky-paths', ['approve']))).not.toContain(
      '本次更改了以下关键配置',
    )

    await stageConfig(repository)
    await repository.script('risky-paths', ['check', 'tsconfig.json'], AGENT_ENV)
    const output = await outputOf(repository.script('risky-paths', ['approve']))
    expect(output).toMatch(
      /本次更改了以下关键配置[^\n]*\n {2}tsconfig\.json（\+1 -1）\n\n暂存区的全部改动/,
    )
    expect(output).toContain('README.md')
  })

  it('approve 在终端里运行时不打开分页器（否则停在 (END) 等按键，确认还没写入）', async () => {
    const repository = await baseRepository()
    await stageConfig(repository)
    // 用 script 命令给脚本一个真实的终端：git 只在输出到终端时才调用分页器
    const command = ['sh', path.join(SCRIPTS_DIR, 'risky-paths.sh'), 'approve']
    // macOS 的 script 是 BSD 版本，Linux 是 util-linux 版本，参数写法不同
    const cliArguments =
      process.platform === 'darwin'
        ? ['-q', '/dev/null', ...command]
        : ['-qec', command.join(' '), '/dev/null']
    const result = await repository.run('script', cliArguments, { GIT_PAGER: 'echo PAGER_USED' })
    expect(result.output).not.toContain('PAGER_USED')
    expect(result.output).toContain('已确认')
  })

  it('人提交只提示，不阻断', async () => {
    const repository = await baseRepository()
    await stageConfig(repository)
    const result = await repository.script('risky-paths', ['check', 'tsconfig.json'])
    expect(result.status).toBe(0)
    expect(result.output).toContain('提示')
  })

  it('approve 显示暂存的改动；没有改动时不写确认', async () => {
    const repository = await baseRepository()
    expect(await outputOf(repository.script('risky-paths', ['approve']))).toContain(
      '暂存区没有改动',
    )
    await stageConfig(repository)
    expect(await outputOf(repository.script('risky-paths', ['approve']))).toContain('tsconfig.json')
  })

  it('approve 后 agent 可以提交；暂存区再变化则确认失效', async () => {
    const repository = await baseRepository()
    await stageConfig(repository)
    expect(await statusOf(repository.script('risky-paths', ['approve']))).toBe(0)
    expect(
      await statusOf(repository.script('risky-paths', ['check', 'tsconfig.json'], AGENT_ENV)),
    ).toBe(0)

    await stageConfig(repository, '{ "a": 2 }\n')
    expect(
      await statusOf(repository.script('risky-paths', ['check', 'tsconfig.json'], AGENT_ENV)),
    ).toBe(1)
  })
})

describe('risky-paths：不算关键改动的新增文件', () => {
  const OLD_SNAPSHOT = 'packages/old/test/__snapshots__/a.test.ts.snap'

  /** 已有一个包 packages/old（带 tsconfig 和快照）的仓库 */
  async function workspace(): Promise<TemporaryRepository> {
    const repository = await TemporaryRepository.create()
    await repository.write('packages/old/package.json', '{ "name": "old" }\n')
    await repository.write('packages/old/tsconfig.json', '{}\n')
    await repository.write(OLD_SNAPSHOT, 'exports[`a`] = `1`\n')
    await repository.stage('.')
    await repository.commit('chore: old', NO_HOOKS)
    return repository
  }

  /** 新建包 packages/new（暂存它的 package.json） */
  async function stageNewPackage(repository: TemporaryRepository): Promise<void> {
    await repository.write('packages/new/package.json', '{ "name": "new" }\n')
    await repository.stage('packages/new/package.json')
  }

  /** 暂存这些文件（内容随意）后，agent 运行 check 的退出码 */
  async function checkAdded(repository: TemporaryRepository, files: string[]): Promise<number> {
    for (const file of files) await repository.write(file, '{}\n')
    await repository.stage(...files)
    return statusOf(repository.script('risky-paths', ['check', ...files], AGENT_ENV))
  }

  it.each([
    'packages/new/tsconfig.json',
    'packages/new/tsconfig.node.json',
    'packages/new/eslint.config.ts',
    'packages/new/.oxlintrc.json',
    'packages/new/.stylelintrc.json',
    'packages/new/.prettierrc.json',
    'packages/new/.dependency-cruiser.ts',
    'packages/new/src/eslint.config.ts',
  ])('新包里新增的工具配置放行：%s', async (file) => {
    const repository = await workspace()
    await stageNewPackage(repository)
    expect(await checkAdded(repository, [file])).toBe(0)
  })

  it.each([
    'packages/new/.prettierignore',
    'packages/new/.eslintignore',
    'packages/new/lefthook.yml',
    'packages/new/.secretlintrc.json',
    // ruleo CLI 的配置决定跑哪些团队的检查，不是随新包带来的工具配置
    'packages/new/ruleo.config.ts',
  ])('新包里新增的 ignore 文件、hooks 配置、ruleo CLI 的配置仍然拦下：%s', async (file) => {
    const repository = await workspace()
    await stageNewPackage(repository)
    expect(await checkAdded(repository, [file])).toBe(1)
  })

  it.each(['packages/old/src/eslint.config.ts', 'packages/old/tsconfig.build.json'])(
    '已有的包里新增配置仍然拦下（子目录的配置会覆盖上层）：%s',
    async (file) => {
      const repository = await workspace()
      expect(await checkAdded(repository, [file])).toBe(1)
    },
  )

  it('没有新增 package.json 时，新目录里的配置按离它最近的已有包算，仍然拦下', async () => {
    const repository = await workspace()
    expect(await checkAdded(repository, ['packages/new/tsconfig.json'])).toBe(1)
  })

  it('已有的配置改名、移进新包仍然拦下（不算新增）', async () => {
    const repository = await workspace()
    await stageNewPackage(repository)
    await repository.run('git', ['mv', 'packages/old/tsconfig.json', 'packages/new/tsconfig.json'])
    expect(
      await statusOf(
        repository.script('risky-paths', ['check', 'packages/new/tsconfig.json'], AGENT_ENV),
      ),
    ).toBe(1)
  })

  it('已有提交的仓库里新建 orphan 分支（没有 HEAD，但暂存区带着原来的文件）仍然拦下', async () => {
    const repository = await workspace()
    await repository.run('git', ['checkout', '-q', '--orphan', 'orphan'])
    await repository.write('packages/old/tsconfig.json', '{ "a": 1 }\n')
    await repository.stage('packages/old/tsconfig.json')
    expect(
      await statusOf(
        repository.script('risky-paths', ['check', 'packages/old/tsconfig.json'], AGENT_ENV),
      ),
    ).toBe(1)
  })

  it('新增的快照放行，改已有的快照仍然拦下', async () => {
    const repository = await workspace()
    expect(await checkAdded(repository, ['packages/old/test/__snapshots__/b.test.ts.snap'])).toBe(0)
    expect(await checkAdded(repository, [OLD_SNAPSHOT])).toBe(1)
  })

  it('放行的文件不出现在清单里，其余照旧拦下', async () => {
    const repository = await workspace()
    await stageNewPackage(repository)
    const files = ['packages/new/tsconfig.json', 'packages/old/tsconfig.json']
    for (const file of files) await repository.write(file, '{ "a": 1 }\n')
    await repository.stage(...files)
    const result = await repository.script('risky-paths', ['check', ...files], AGENT_ENV)
    expect(result.status).toBe(1)
    expect(firstLine(result)).toBe(
      '本次更改了以下关键配置，需要人工确认：packages/old/tsconfig.json',
    )
    expect(result.output).not.toContain('packages/new/tsconfig.json')
  })
})

/** 推送时的判定（pre-push）要真实的远端和 git push，在 e2e.test.ts 里 */
describe('linear-history check：给 CI 用', () => {
  /** main 往前走了一步，feat 从旧的 main 分出来 */
  async function diverged(): Promise<TemporaryRepository> {
    const repository = await TemporaryRepository.create({ tools: [] })
    await repository.prepareGit('switch', '-q', '-c', 'feat')
    await repository.addCommit('a')
    await repository.prepareGit('switch', '-q', 'main')
    await repository.addCommit('b')
    await repository.prepareGit('switch', '-q', 'feat')
    return repository
  }

  it('用 rebase 同步主分支：通过，没有输出', async () => {
    const repository = await diverged()
    await repository.prepareGit('rebase', '-q', 'main')
    const result = await repository.script('linear-history', ['check', 'main'])
    expect(result).toMatchObject({ output: '', status: 0 })
  })

  it('分支里合并过主分支：拦下，第一行是说明，列出合并提交；可以指定检查哪个提交', async () => {
    const repository = await diverged()
    await repository.prepareGit('merge', '-q', 'main', '-m', '合并主分支')
    const result = await repository.script('linear-history', ['check', 'main'])
    expect(result.status, result.output).toBe(1)
    expect(firstLine(result)).toBe(
      '比 main 多出来的提交里有 1 个合并提交，提交历史要保持一条直线：',
    )
    expect(result.output).toMatch(/^ {2}[\da-f]{7,} 合并主分支$/m)
    expect(result.output).toContain('git rebase')
    expect(await statusOf(repository.script('linear-history', ['check', 'main', 'feat~1']))).toBe(0)
  })

  it('目标分支里原来就有的合并提交不报', async () => {
    const repository = await diverged()
    await repository.prepareGit('switch', '-q', 'main')
    await repository.prepareGit('merge', '-q', 'feat', '-m', '旧的合并提交')
    await repository.prepareGit('switch', '-q', '-c', 'next')
    await repository.addCommit('c')
    const result = await repository.script('linear-history', ['check', 'main'])
    expect(result).toMatchObject({ output: '', status: 0 })
  })

  it('超过 10 个只列前 10 个，说明里写总数', async () => {
    const repository = await diverged()
    for (let index = 0; index < 11; index += 1) {
      await repository.prepareGit('switch', '-q', 'main')
      await repository.addCommit(`main-${index}`)
      await repository.prepareGit('switch', '-q', 'feat')
      await repository.prepareGit('merge', '-q', 'main', '-m', `合并 ${index}`)
    }
    const result = await repository.script('linear-history', ['check', 'main'])
    expect(firstLine(result)).toContain('有 11 个合并提交')
    expect(result.output.match(/^ {2}[\da-f]{7,} 合并/gm)).toHaveLength(10)
  })

  it('浅克隆查不准：报错，不当作通过', async () => {
    const repository = await diverged()
    await repository.prepareGit('clone', '-q', '--depth=1', `file://${repository.dir}`, 'shallow')
    const result = await repository.run('sh', [
      '-c',
      `cd shallow && sh "${path.join(SCRIPTS_DIR, 'linear-history.sh')}" check HEAD`,
    ])
    expect(result.status, result.output).toBe(2)
    expect(firstLine(result)).toContain('浅克隆')
  })

  it.each([
    { cliArguments: ['check'], first: '缺少目标分支' },
    { cliArguments: ['check', 'origin/main'], first: '找不到 origin/main' },
    { cliArguments: ['check', 'main', 'no-such'], first: '找不到 no-such' },
    { cliArguments: ['unknown'], first: '未知模式：unknown' },
    { cliArguments: [], first: '未知模式：' },
  ])('用法不对时报错：$cliArguments', async ({ cliArguments, first }) => {
    const repository = await TemporaryRepository.create({ tools: [] })
    const result = await repository.script('linear-history', cliArguments)
    expect(result.status, result.output).toBe(2)
    expect(firstLine(result)).toContain(first)
  })
})

describe('工具检测（oxlint / eslint / stylelint / format / secrets / typecheck）', () => {
  it.each([
    { files: {}, packageJson: {}, script: 'oxlint', status: 0, text: '项目未使用 oxlint，跳过' },
    { files: {}, packageJson: {}, script: 'eslint', status: 0, text: '项目未使用 eslint，跳过' },
    { files: {}, packageJson: {}, script: 'format', status: 0, text: '项目未使用 prettier，跳过' },
    {
      files: {},
      packageJson: {},
      script: 'stylelint',
      status: 0,
      text: '项目未使用 stylelint，跳过',
    },
    {
      files: { '.stylelintrc.json': '{}' },
      packageJson: {},
      script: 'stylelint',
      status: 1,
      text: '.stylelintrc.json',
    },
    // 有 turbo.json 就要用 turbo：没装时报错，而不是退回 pnpm
    {
      files: {
        'packages/a/package.json': '{ "name": "a", "scripts": { "typecheck": "true" } }',
        'pnpm-workspace.yaml': 'packages: [packages/*]',
        'turbo.json': '{}',
      },
      packageJson: {},
      script: 'typecheck',
      status: 1,
      text: '未安装 turbo，但存在配置文件 turbo.json',
    },
    {
      files: {},
      packageJson: {},
      script: 'secrets',
      status: 0,
      text: '项目未使用 secretlint，跳过',
    },
    {
      files: {},
      packageJson: { devDependencies: { oxlint: '^1' } },
      script: 'oxlint',
      status: 1,
      text: 'package.json 中声明了它',
    },
    {
      files: {},
      packageJson: { devDependencies: { secretlint: '^14' } },
      script: 'secrets',
      status: 1,
      text: 'package.json',
    },
    {
      files: {},
      packageJson: { prettier: { semi: false } },
      script: 'format',
      status: 1,
      text: 'package.json',
    },
    {
      files: { '.prettierrc.json': '{}' },
      packageJson: {},
      script: 'format',
      status: 1,
      text: '.prettierrc.json',
    },
    {
      files: { 'eslint.config.mjs': 'export default []' },
      packageJson: {},
      script: 'eslint',
      status: 1,
      text: 'eslint.config.mjs',
    },
  ])(
    '没装工具：$script $packageJson $files → $status',
    async ({ files, packageJson, script, status, text }) => {
      const repository = await TemporaryRepository.create({
        packageJson: { name: 'consumer', ...packageJson },
        tools: [],
      })
      for (const [file, content] of Object.entries(files)) await repository.write(file, content)
      await repository.write('a.ts', 'export const a = 1\n')
      // typecheck.sh 用 git grep 找 package.json，需要它们已被跟踪
      await repository.stage('.')
      const target = script === 'typecheck' ? 'packages/a/src/a.ts' : 'a.ts'
      const result = await repository.script(script, [target])
      expect(result.status, result.output).toBe(status)
      expect(result.output).toContain(text)
    },
  )

  it('eslint：跳过不在任何 eslint.config.* 范围内的文件', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write(
      'packages/a/eslint.config.mjs',
      "export default [{ rules: { 'no-console': 'error' } }]\n",
    )
    await repository.write('packages/a/src/ok.js', 'export const a = 1\n')
    await repository.write('root script.js', 'console.log(1)\n')
    expect(await outputOf(repository.script('eslint', ['root script.js']))).toContain('跳过')
    const result = await repository.script('eslint', ['root script.js', 'packages/a/src/ok.js'])
    expect(result.status, result.output).toBe(0)
  })

  it('eslint：每个文件使用离它最近的配置', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write(
      'packages/a/eslint.config.mjs',
      "export default [{ rules: { 'no-console': 'error' } }]\n",
    )
    await repository.write('packages/b/eslint.config.mjs', 'export default []\n')
    await repository.write('packages/a/x.js', 'console.log(1)\n')
    await repository.write('packages/b/x.js', 'console.log(1)\n')
    expect(await statusOf(repository.script('eslint', ['packages/b/x.js']))).toBe(0)
    expect(await statusOf(repository.script('eslint', ['packages/a/x.js']))).toBe(1)
  })
})

describe('is_minified：文件名带 .min. / .prod. 一段，且有超过 500 个字符的行', () => {
  const LONG = `var a=1;${'a.x=1;'.repeat(100)}\n`
  it.each([
    { file: 'vendor/jquery.min.js', content: LONG, minified: true },
    { file: 'lib/vue.runtime.esm-browser.prod.js', content: LONG, minified: true },
    { file: 'vendor/chart.min.v4.cjs', content: LONG, minified: true },
    { file: 'vendor/a.min.scss', content: LONG, minified: true },
    // 名字像压缩产物，但内容是手写的
    { file: 'webpack.prod.js', content: 'export default {}\n', minified: false },
    { file: 'vite.config.prod.js', content: 'export default {}\n', minified: false },
    { file: 'webpack.prod.config.js', content: 'export default {}\n', minified: false },
    { file: 'src/config.prod.test.js', content: 'export default {}\n', minified: false },
    // 内容很长，但名字里没有单独的 min / prod 一段
    { file: 'src/admin.js', content: LONG, minified: false },
    { file: 'src/minify.js', content: LONG, minified: false },
    { file: 'src/product.js', content: LONG, minified: false },
    // 恰好 500 个字符不算
    { file: 'a.min.js', content: `${'x'.repeat(500)}\n`, minified: false },
    { file: 'b.min.js', content: `${'x'.repeat(501)}\n`, minified: true },
  ])('$file → $minified', async ({ content, file, minified }) => {
    const repository = await TemporaryRepository.create({ git: false })
    await repository.write(file, content)
    const tool = path.join(SCRIPTS_DIR, 'tool.sh')
    const result = await repository.run('sh', ['-c', '. "$0"; is_minified "$1"', tool, file])
    expect(result.status).toBe(minified ? 0 : 1)
  })

  it('文件不存在（如已删除）：不算', async () => {
    const repository = await TemporaryRepository.create({ git: false })
    const tool = path.join(SCRIPTS_DIR, 'tool.sh')
    expect(
      await statusOf(repository.run('sh', ['-c', '. "$0"; is_minified "$1"', tool, 'gone.min.js'])),
    ).toBe(1)
  })
})

describe('typecheck：只检查暂存文件所在的包和依赖它们的包', () => {
  const RUNNERS = [
    { label: 'turbo', turbo: true },
    { label: 'pnpm -r', turbo: false },
  ]

  it.each(RUNNERS)('$label：改了 a，检查 a 和依赖 a 的 b，不检查 c', async ({ turbo }) => {
    const repository = await createWorkspace({ turbo })
    const result = await repository.script('typecheck', ['packages/a/src/index.ts'])
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['a', 'b'])
  })

  it.each(RUNNERS)('$label：同一个包的多个文件只算一次，多个包一起检查', async ({ turbo }) => {
    const repository = await createWorkspace({ turbo })
    const result = await repository.script('typecheck', [
      'packages/c/src/index.ts',
      'packages/c/src/other.ts',
      'packages/b/src/index.ts',
    ])
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(turbo ? ['a', 'b', 'c'] : ['b', 'c'])
  })

  it.each(RUNNERS)('$label：依赖方的类型错误也会拦下，第一行是说明', async ({ turbo }) => {
    const repository = await createWorkspace({ turbo })
    await repository.write('packages/b/src/index.ts', 'TYPE_ERROR\n')
    await repository.stage('packages/b/src/index.ts')
    const result = await repository.script('typecheck', ['packages/a/src/index.ts'])
    expect(result.status, result.output).not.toBe(0)
    expect(firstLine(result)).toBe('类型检查未通过，按下面的报错修改：')
  })

  it('包本身没有 typecheck 脚本：只检查有脚本的依赖方', async () => {
    const repository = await createWorkspace({ turbo: false, withScript: ['b'] })
    const result = await repository.script('typecheck', ['packages/a/src/index.ts'])
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['b'])
  })

  it.each(RUNNERS)('$label：哪个包都没有 typecheck 脚本时跳过', async ({ turbo }) => {
    const repository = await createWorkspace({ turbo, withScript: [] })
    const result = await repository.script('typecheck', ['packages/a/src/index.ts'])
    expect(result.status, result.output).toBe(0)
    expect(result.output).toContain('没有包提供 typecheck 脚本，跳过')
  })

  it.each(RUNNERS)('$label：monorepo 根目录的文件不检查', async ({ turbo }) => {
    const repository = await createWorkspace({ turbo })
    const result = await repository.script('typecheck', ['vite.config.ts', 'scripts/a.ts'])
    expect(result.status, result.output).toBe(0)
    expect(result.output).toContain('暂存文件都不属于任何子包，跳过')
    expect(await checkedPackages(repository)).toEqual([])
  })

  describe('根目录本身是应用（根目录 package.json 用 workspace: 依赖了 a）', () => {
    const ROOT_APPS = [
      { label: 'pnpm -r', options: { turbo: false, rootDependencies: ['a'] } },
      {
        label: 'turbo，声明了 //#typecheck',
        options: { turbo: true, rootDependencies: ['a'], rootTask: true },
      },
    ]

    it.each(ROOT_APPS)('$label：根目录的文件：检查根目录这个包', async ({ options }) => {
      const repository = await createWorkspace(options)
      const result = await repository.script('typecheck', ['src/main.ts'])
      expect(result.status, result.output).toBe(0)
      expect(await checkedPackages(repository)).toEqual(['consumer'])
    })

    it.each(ROOT_APPS)('$label：改了 a：根目录也作为依赖方检查', async ({ options }) => {
      const repository = await createWorkspace(options)
      const result = await repository.script('typecheck', ['packages/a/src/index.ts'])
      expect(result.status, result.output).toBe(0)
      // turbo 把根目录依赖的包算作所有包的依赖，a 变了连无关的 c 也会带上（多半命中缓存），pnpm 不会
      const unrelated = options.turbo ? ['c'] : []
      expect(await checkedPackages(repository)).toEqual(['a', 'b', ...unrelated, 'consumer'])
    })

    it.each(ROOT_APPS)('$label：改了根目录不依赖的 c：不检查根目录', async ({ options }) => {
      const repository = await createWorkspace(options)
      const result = await repository.script('typecheck', ['packages/c/src/index.ts'])
      expect(result.status, result.output).toBe(0)
      expect(await checkedPackages(repository)).toEqual(['c'])
    })

    it.each(ROOT_APPS)('$label：根目录的类型错误拦下', async ({ options }) => {
      const repository = await createWorkspace(options)
      await repository.write('src/main.ts', 'TYPE_ERROR\n')
      await repository.stage('src/main.ts')
      const result = await repository.script('typecheck', ['src/main.ts'])
      expect(result.status, result.output).not.toBe(0)
      expect(firstLine(result)).toBe('类型检查未通过，按下面的报错修改：')
    })

    it.each(ROOT_APPS)(
      '$label：检查根目录时，仓库里任何未跟踪的文件都会拦下（根目录的 typecheck 读哪些文件看不出来）',
      async ({ options }) => {
        const repository = await createWorkspace(options)
        await repository.write('packages/c/src/new.ts', 'export const d = 1\n')
        const result = await repository.script('typecheck', ['src/main.ts'])
        expect(result.status, result.output).not.toBe(0)
        expect(result.output).toContain('packages/c/src/new.ts')
      },
    )

    it('只在 devDependencies 里用 workspace:（工具型的根目录）：根目录的文件仍然不检查，改了 a 也不检查根目录', async () => {
      const repository = await createWorkspace({
        turbo: false,
        rootDependencies: ['a'],
        rootDependencyField: 'devDependencies',
      })
      const root = await repository.script('typecheck', ['src/main.ts'])
      expect(root.status, root.output).toBe(0)
      expect(root.output).toContain('暂存文件都不属于任何子包，跳过')
      const a = await repository.script('typecheck', ['packages/a/src/index.ts'])
      expect(a.status, a.output).toBe(0)
      expect(await checkedPackages(repository)).toEqual(['a', 'b'])
    })

    it('turbo.json 没有声明 //#typecheck：根目录的文件仍然不检查', async () => {
      const repository = await createWorkspace({ turbo: true, rootDependencies: ['a'] })
      const result = await repository.script('typecheck', ['src/main.ts'])
      expect(result.status, result.output).toBe(0)
      expect(result.output).toContain('暂存文件都不属于任何子包，跳过')
    })
  })

  it('不传参数时从 git 取暂存的文件：文件名含中文也照常检查', async () => {
    const repository = await createWorkspace({ turbo: false })
    await repository.write('packages/a/src/工具.ts', 'export const tool = 1\n')
    await repository.stage('packages/a/src/工具.ts')
    const result = await repository.script('typecheck', [])
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['a', 'b'])
  })

  it.each(RUNNERS)(
    '$label：要检查的包里有中文名的未暂存改动、未跟踪文件：拦下',
    async ({ turbo }) => {
      const repository = await createWorkspace({ turbo })
      await repository.write('packages/a/src/工具.ts', 'export const tool = 1\n')
      await repository.stage('packages/a/src/工具.ts')
      await repository.commit('chore: 工具', NO_HOOKS)
      await repository.write('packages/a/src/工具.ts', 'export const tool = 2\n')
      await repository.write('packages/b/src/新文件.ts', 'export const x = 1\n')
      await repository.write('packages/a/src/index.ts', 'export const a = 2\n')
      await repository.stage('packages/a/src/index.ts')
      const result = await repository.script('typecheck', [])
      expect(result.status, result.output).not.toBe(0)
      expect(result.output).toContain('  packages/a/src/工具.ts')
      expect(result.output).toContain('  packages/b/src/新文件.ts')
    },
  )

  it('从软链接路径进入仓库（PWD 是软链接）：仍能认出要检查的包里未跟踪的文件', async () => {
    const repository = await createWorkspace({ turbo: false })
    const link = `${repository.dir}-link`
    await symlink(repository.dir, link)
    await repository.write('packages/b/src/new.ts', 'export const x = 1\n')
    const script = path.join(SCRIPTS_DIR, 'typecheck.sh')
    // cd 进软链接后 shell 把 PWD 设为软链接路径，typecheck.sh 继承它
    const result = await repository.run('sh', [
      '-c',
      'cd "$0" && sh "$1" packages/a/src/index.ts',
      link,
      script,
    ])
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toContain('  packages/b/src/new.ts')
  })

  it.each([
    { content: 'export const a = 1\n', status: 0 },
    { content: 'TYPE_ERROR\n', status: 1 },
  ])('单包项目：npm run typecheck（$status）', async ({ content, status }) => {
    const repository = await TemporaryRepository.create({
      packageJson: { name: 'consumer', scripts: { typecheck: '! grep -q TYPE_ERROR src/a.ts' } },
    })
    await repository.write('src/a.ts', content)
    await repository.stage('src/a.ts')
    const result = await repository.script('typecheck', ['src/a.ts'])
    expect(result.status, result.output).toBe(status)
  })

  it('单包项目没有 typecheck 脚本：跳过', async () => {
    const repository = await TemporaryRepository.create()
    const output = await outputOf(repository.script('typecheck', ['a.ts']))
    expect(output).toContain('package.json 中没有 typecheck 脚本，跳过')
  })

  // pnpm 10 的设置也写在 pnpm-workspace.yaml 里（pnpm approve-builds 会在单包项目里生成它）。
  // 没有 packages 字段、或它是空数组时，pnpm 只认根目录，要按单包项目检查
  describe.each([
    { label: '只有设置', workspace: 'onlyBuiltDependencies:\n  - esbuild\n' },
    { label: 'packages 是空数组', workspace: 'packages: []\nonlyBuiltDependencies: [esbuild]\n' },
    { label: '空文件', workspace: '' },
    // 缩进的 packages 是别的设置的子字段，不是子包列表
    { label: 'packages 不在顶层', workspace: 'updateConfig:\n  packages:\n    - a\n' },
  ])('pnpm-workspace.yaml 没有声明子包（$label）：按单包项目检查', ({ workspace }) => {
    async function singlePackage(content: string): Promise<TemporaryRepository> {
      const repository = await TemporaryRepository.create({
        packageJson: { name: 'consumer', scripts: { typecheck: '! grep -q TYPE_ERROR src/a.ts' } },
      })
      await repository.write('pnpm-workspace.yaml', workspace)
      await repository.write('src/a.ts', content)
      await repository.stage('pnpm-workspace.yaml', 'src/a.ts')
      return repository
    }

    it('类型错误：拦下', async () => {
      const repository = await singlePackage('TYPE_ERROR\n')
      const result = await repository.script('typecheck', ['src/a.ts'])
      expect(result.status, result.output).toBe(1)
      expect(firstLine(result)).toBe('类型检查未通过，按下面的报错修改：')
    })

    it('没有类型错误：通过，不打印「跳过」', async () => {
      const repository = await singlePackage('export const a = 1\n')
      const result = await repository.script('typecheck', ['src/a.ts'])
      expect(result.status, result.output).toBe(0)
      expect(result.output).not.toContain('跳过')
    })
  })

  it.each([
    { label: '行内数组', workspace: 'packages: [packages/*]\n' },
    { label: '带引号的键', workspace: '"packages":\n  - "packages/*"\n' },
    {
      label: '前面有别的设置',
      workspace: "onlyBuiltDependencies: [esbuild]\npackages:\n  - 'packages/*'\n",
    },
  ])('pnpm-workspace.yaml 声明了子包（$label）：仍按 monorepo 检查', async ({ workspace }) => {
    const repository = await createWorkspace({ turbo: false })
    await repository.write('pnpm-workspace.yaml', workspace)
    await repository.stage('pnpm-workspace.yaml')
    const result = await repository.script('typecheck', ['packages/a/src/index.ts'])
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['a', 'b'])
  })
})
