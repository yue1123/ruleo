/**
 * 第 2 层：脚本。不经过 lefthook，直接运行 scripts/ 下的脚本，用表格覆盖每条规则的判定边界。
 * 另外对所有脚本做静态检查：语法、LF 换行、只用 POSIX sh 的写法、变量紧挨中文时加花括号。
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AGENT_ENV, NO_HOOKS, outputOf, PKG_DIR, statusOf, TempRepo } from './helpers.ts'

const SCRIPTS_DIR = path.join(PKG_DIR, 'scripts')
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
    const repo = await TempRepo.create()
    const result = await repo.run('sh', ['-n', path.join(SCRIPTS_DIR, file)])
    expect(result.status, result.output).toBe(0)
  })
})

describe('forbidden-files', () => {
  it.each([
    { files: ['src/a.ts', '.env.example', 'apps/web/.env.example'], status: 0 },
    { files: ['.env'], status: 1 },
    { files: ['apps/web/.env.production'], status: 1 },
    { files: ['packages/ui/dist/index.js'], status: 1 },
    { files: ['docs/distribution.md'], status: 0 },
  ])('$files → $status', async ({ files, status }) => {
    const repo = await TempRepo.create()
    expect(await statusOf(repo.script('forbidden-files', files))).toBe(status)
  })
})

describe('no-only-tests', () => {
  it.each([
    { content: 'it("a", () => {})\nconst onlyOne = 1\n', status: 0 },
    { content: 'it.only("a", () => {})\n', status: 1 },
    { content: '  describe.only("a", () => {})\n', status: 1 },
    { content: 'test.describe.only("playwright", () => {})\n', status: 1 },
    { content: 'myit.only("not a test fn")\n', status: 0 },
  ])('$content → $status', async ({ content, status }) => {
    const repo = await TempRepo.create()
    await repo.write('a b.test.ts', content)
    expect(await statusOf(repo.script('no-only-tests', ['a b.test.ts']))).toBe(status)
  })

  it('文件不存在时报错，而不是当成通过', async () => {
    const repo = await TempRepo.create()
    expect(await statusOf(repo.script('no-only-tests', ['missing.test.ts']))).toBe(2)
  })
})

describe('commit-msg 脚本', () => {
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
    // git commit -v：剪刀线之后的 diff 不算提交信息
    {
      expected: [0, 0],
      message: `fix: a\n${scissors}\ndiff --git a/x b/x\n+Co-Authored-By: in diff\n`,
    },
  ])('$message', async ({ expected, message }) => {
    const repo = await TempRepo.create()
    await repo.write('MSG', message)
    const actual = await Promise.all(
      ['conventional-commits', 'commit-no-co-author'].map((name) =>
        statusOf(repo.script(name, ['MSG'])),
      ),
    )
    expect(actual).toEqual(expected)
  })
})

describe('commit-body', () => {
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
    // 署名行由 commit-no-co-author 负责，这里不重复报（否则 Git 客户端弹窗的第一行可能是 commit-body 的报错）
    { message: 'fix: 带署名\n\n- 改动\n\nCo-Authored-By: X <x@example.com>\n', status: 0 },
  ])('$message → $status', async ({ message, status }) => {
    const repo = await TempRepo.create()
    await repo.write('MSG', message)
    const result = await repo.script('commit-body', ['MSG'])
    expect(result.status, result.output).toBe(status)
  })

  it('失败时指出不是列表的行', async () => {
    const repo = await TempRepo.create()
    await repo.write('MSG', 'fix: a\n\n第一段说明\n- 新增 A\n')
    const output = await outputOf(repo.script('commit-body', ['MSG']))
    expect(output).toContain('  第一段说明')
    expect(output).not.toContain('新增 A')
  })
})

describe('risky-changes', () => {
  async function baseRepo(): Promise<TempRepo> {
    const repo = await TempRepo.create()
    await repo.write('src/a.ts', 'export const a = 1\n')
    await repo.write('src/old.test.ts', 'it("x", () => {})\n')
    await repo.stage('src')
    await repo.commit('chore: base', NO_HOOKS)
    return repo
  }

  it.each([
    { content: '// eslint-disable-next-line no-console\n', risky: true },
    { content: '/* oxlint-disable */\n', risky: true },
    { content: '// @ts-ignore\n', risky: true },
    { content: '// @ts-expect-error\n', risky: true },
    { content: '// @ts-nocheck\n', risky: true },
    { content: '/* c8 ignore next */\n', risky: true },
    { content: 'test.skip("x", () => {})\n', risky: true },
    { content: 'test.describe.skip("pw", () => {})\n', risky: true },
    { content: 'it.todo("x")\n', risky: true },
    { content: 'xit("x")\n', risky: true },
    { content: 'const suite = it.skipper\n', risky: false },
    { content: 'export const b = 2\n', risky: false },
  ])('新增 $content → risky=$risky', async ({ content, risky }) => {
    const repo = await baseRepo()
    await repo.write('src/a.ts', `export const a = 1\n${content}`)
    await repo.stage('src/a.ts')
    const result = await repo.script('risky-changes', ['check', 'src/a.ts'], AGENT_ENV)
    expect(result.status, result.output).toBe(risky ? 1 : 0)
    if (risky) expect(result.output).toContain('src/a.ts:2')
  })

  it('删除测试文件', async () => {
    const repo = await baseRepo()
    await repo.git('rm', '-q', 'src/old.test.ts')
    const result = await repo.script('risky-changes', ['check'], AGENT_ENV)
    expect(result.status).toBe(1)
    expect(result.output).toContain('src/old.test.ts  （删除了测试文件）')
  })

  it('paths：传进来的每个文件都是关键路径（已被 lefthook 的 glob 筛过）', async () => {
    const repo = await baseRepo()
    await repo.write('tsconfig.json', '{}\n')
    await repo.stage('tsconfig.json')
    const result = await repo.script('risky-changes', ['paths', 'tsconfig.json'], AGENT_ENV)
    expect(result.status).toBe(1)
    expect(result.output).toContain('tsconfig.json  （关键路径）')
    expect(await statusOf(repo.script('risky-changes', ['paths'], AGENT_ENV))).toBe(0)
  })

  it.each([
    { env: { AI_AGENT: 'claude-code' }, label: 'AI_AGENT', status: 1 },
    { env: { CLAUDECODE: '1' }, label: 'CLAUDECODE', status: 1 },
    { env: { LEFTHOOK_AGENT: '1' }, label: 'LEFTHOOK_AGENT=1', status: 1 },
    {
      env: { CLAUDECODE: '1', LEFTHOOK_AGENT: '0' },
      label: 'LEFTHOOK_AGENT=0 覆盖自动识别',
      status: 0,
    },
    { env: {}, label: '都没有（人）', status: 0 },
  ])('识别 agent：$label → $status', async ({ env, status }) => {
    const repo = await baseRepo()
    await repo.write('src/a.ts', '// @ts-nocheck\n')
    await repo.stage('src/a.ts')
    expect(await statusOf(repo.script('risky-changes', ['check', 'src/a.ts'], env))).toBe(status)
  })

  it('人提交只提示，不阻断', async () => {
    const repo = await baseRepo()
    await repo.write('src/a.ts', '// @ts-nocheck\n')
    await repo.stage('src/a.ts')
    const result = await repo.script('risky-changes', ['check', 'src/a.ts'])
    expect(result.status).toBe(0)
    expect(result.output).toContain('提示')
  })

  it('approve 显示暂存的改动；没有改动时不写确认', async () => {
    const repo = await baseRepo()
    expect(await outputOf(repo.script('risky-changes', ['approve']))).toContain('暂存区没有改动')
    await repo.write('src/a.ts', '// @ts-nocheck\n')
    await repo.stage('src/a.ts')
    expect(await outputOf(repo.script('risky-changes', ['approve']))).toContain('src/a.ts')
  })

  it('approve 后 agent 可以提交；暂存区再变化则确认失效', async () => {
    const repo = await baseRepo()
    await repo.write('src/a.ts', '// @ts-nocheck\n')
    await repo.stage('src/a.ts')
    expect(await statusOf(repo.script('risky-changes', ['approve']))).toBe(0)
    expect(await statusOf(repo.script('risky-changes', ['check', 'src/a.ts'], AGENT_ENV))).toBe(0)

    await repo.write('src/a.ts', '// @ts-nocheck\nexport const changed = 1\n')
    await repo.stage('src/a.ts')
    expect(await statusOf(repo.script('risky-changes', ['check', 'src/a.ts'], AGENT_ENV))).toBe(1)
  })
})

describe('工具检测（oxlint / eslint / format / secrets）', () => {
  it.each([
    { files: {}, packageJson: {}, script: 'oxlint', status: 0, text: '项目未使用 oxlint，跳过' },
    { files: {}, packageJson: {}, script: 'eslint', status: 0, text: '项目未使用 eslint，跳过' },
    { files: {}, packageJson: {}, script: 'format', status: 0, text: '项目未使用 prettier，跳过' },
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
      packageJson: { devDependencies: { secretlint: '^13' } },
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
      const repo = await TempRepo.create({
        packageJson: { name: 'consumer', ...packageJson },
        tools: [],
      })
      for (const [file, content] of Object.entries(files)) await repo.write(file, content)
      await repo.write('a.ts', 'export const a = 1\n')
      const result = await repo.script(script, ['a.ts'])
      expect(result.status, result.output).toBe(status)
      expect(result.output).toContain(text)
    },
  )

  it('eslint：跳过不在任何 eslint.config.* 范围内的文件', async () => {
    const repo = await TempRepo.create()
    await repo.write(
      'packages/a/eslint.config.mjs',
      "export default [{ rules: { 'no-console': 'error' } }]\n",
    )
    await repo.write('packages/a/src/ok.js', 'export const a = 1\n')
    await repo.write('root script.js', 'console.log(1)\n')
    expect(await outputOf(repo.script('eslint', ['root script.js']))).toContain('跳过')
    const result = await repo.script('eslint', ['root script.js', 'packages/a/src/ok.js'])
    expect(result.status, result.output).toBe(0)
  })

  it('eslint：每个文件使用离它最近的配置', async () => {
    const repo = await TempRepo.create()
    await repo.write(
      'packages/a/eslint.config.mjs',
      "export default [{ rules: { 'no-console': 'error' } }]\n",
    )
    await repo.write('packages/b/eslint.config.mjs', 'export default []\n')
    await repo.write('packages/a/x.js', 'console.log(1)\n')
    await repo.write('packages/b/x.js', 'console.log(1)\n')
    expect(await statusOf(repo.script('eslint', ['packages/b/x.js']))).toBe(0)
    expect(await statusOf(repo.script('eslint', ['packages/a/x.js']))).toBe(1)
  })
})
