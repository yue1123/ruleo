/**
 * 第 3 层：端到端。在临时仓库里执行真实的 git commit，经过 lefthook 和真实的 oxlint、ESLint、stylelint、Prettier、secretlint、turbo，
 * 断言提交是否被拦下、提交进去的内容、输出里给 agent 的提示。覆盖的是脚本单测测不到的部分：
 * extends 合并、piped 顺序、stage_fixed 重新暂存、{staged_files} 传参、人 / agent 两套配置。
 */
import { describe, expect } from 'vitest'
import {
  AGENT_ENV,
  checkedPackages,
  createWorkspace,
  DEFAULT_CONFIG,
  firstLine,
  it,
  NO_HOOKS,
  statusOf,
  TempRepo,
} from './helpers.ts'

/**
 * ESLint 配置：prefer-const 可以自动修复，no-console 不能（用来区分「修好了」和「拦下了」），两者都不在 oxlint 的默认规则里。
 * 没写 files 时 flat config 只匹配 .js / .mjs / .cjs，所以 ESLint 相关的用例用 .js 文件
 */
const ESLINT_CONFIG =
  "export default [{ rules: { 'no-console': 'error', 'prefer-const': 'error' } }]\n"

/** 运行时拼出来的 GitHub token，源码里不出现完整的样子，免得本仓库自己的 secrets 检查拦下这个测试文件 */
const FAKE_TOKEN = ['ghp', '_', 'abcdefghij'.repeat(3), '012345'].join('')

/**
 * 汇总里失败的 job 显示为「<符号> <job>: <fail_text>」。符号随终端而变（✗ / 🥊），只匹配后半部分；
 * 成功和跳过的 job 没有冒号
 */
function failedJob(job: string): RegExp {
  return new RegExp(`^\\S+ ${job}: `, 'm')
}

async function repoWithEslint(): Promise<TempRepo> {
  const repo = await TempRepo.create()
  await repo.write('eslint.config.mjs', ESLINT_CONFIG)
  await repo.stage('eslint.config.mjs')
  await repo.commit('chore: eslint', NO_HOOKS)
  return repo
}

describe('pre-commit', () => {
  it('通过时，oxlint / ESLint / Prettier 的修复结果进入提交', async () => {
    const repo = await repoWithEslint()
    await repo.write('src/a.js', "let a = {x:1,  y:'2'}\nexport { a }\n")
    await repo.stage('src/a.js')
    const result = await repo.commit('feat: add a')
    expect(result.status, result.output).toBe(0)
    expect(await repo.committed('src/a.js')).toBe('const a = { x: 1, y: "2" };\nexport { a };\n')
  })

  it('stage_fixed 不会把未暂存的改动带进提交', async () => {
    const repo = await TempRepo.create()
    await repo.write('a.ts', 'export const a = {x:1}\n')
    await repo.stage('a.ts')
    await repo.write('a.ts', 'export const a = {x:1}\nexport const unstaged = 1\n')
    const result = await repo.commit('feat: a')
    expect(result.status, result.output).toBe(0)
    expect(await repo.committed('a.ts')).toBe('export const a = { x: 1 };\n')
    expect(await repo.read('a.ts')).toContain('unstaged')
  })

  it.each([
    {
      content: 'TOKEN=1\n',
      file: '.env',
      first: '不要提交环境变量文件或构建产物：.env',
      job: 'forbidden-files',
    },
    {
      content: `export const token = '${FAKE_TOKEN}'\n`,
      file: 'config.ts',
      first: '疑似提交了密钥或令牌',
      job: 'secrets',
    },
    {
      content: 'debugger\nexport const a = 1\n',
      file: 'a.ts',
      first: 'oxlint 检查未通过',
      job: 'oxlint',
    },
    { content: 'export const = \n', file: 'broken.ts', first: 'oxlint 检查未通过', job: 'oxlint' },
    { content: 'console.log(1)\n', file: 'a.js', first: 'ESLint 检查未通过', job: 'eslint' },
    { content: '{ broken\n', file: 'a.json', first: 'Prettier 无法格式化', job: 'format' },
  ])('$job 拦下 $file', async ({ content, file, first, job }) => {
    const repo = await repoWithEslint()
    await repo.write(file, content)
    await repo.stage(file)
    const before = await repo.commitCount()
    const result = await repo.commit('feat: x')
    expect(result.status, result.output).not.toBe(0)
    expect(await repo.commitCount()).toBe(before)
    expect(result.output, result.output).toMatch(failedJob(job))
    // VS Code 等 Git 客户端的弹窗只显示第一行
    expect(firstLine(result), result.raw).toContain(first)
  })

  it('没装的工具跳过，提交照常通过', async () => {
    const repo = await TempRepo.create({ tools: ['oxlint'] })
    await repo.write('a.ts', 'export const a = {x:1}\n')
    await repo.stage('a.ts')
    const result = await repo.commit('feat: a')
    expect(result.status, result.output).toBe(0)
    expect(await repo.committed('a.ts')).toBe('export const a = {x:1}\n')
  })

  it('声明了却没装的工具拦下提交', async () => {
    const repo = await TempRepo.create({
      packageJson: { devDependencies: { prettier: '^3' }, name: 'consumer' },
      tools: [],
    })
    await repo.write('a.ts', 'export const a = 1\n')
    await repo.stage('a.ts')
    const result = await repo.commit('feat: a')
    expect(result.status).not.toBe(0)
    expect(result.output).toContain('未安装 prettier')
  })

  it('使用方用 exclude_tags 关闭规则', async () => {
    const repo = await TempRepo.create({
      config:
        'extends:\n  - node_modules/@ruleo/lefthook-config/lefthook.yml\npre-commit:\n  exclude_tags: [lockfile, forbidden-files]\n',
    })
    await repo.write('.env', 'TOKEN=1\n')
    await repo.stage('.env')
    const result = await repo.commit('chore: env')
    expect(result.status, result.output).toBe(0)
  })
})

describe('stylelint', () => {
  /** color-hex-length 可以自动修复，color-no-invalid-hex 不能 */
  async function repoWithStylelint(): Promise<TempRepo> {
    const repo = await TempRepo.create()
    const config = { rules: { 'color-hex-length': 'short', 'color-no-invalid-hex': true } }
    await repo.write('.stylelintrc.json', `${JSON.stringify(config)}\n`)
    await repo.stage('.stylelintrc.json')
    await repo.commit('chore: stylelint', NO_HOOKS)
    return repo
  }

  it('修复结果进入提交', async () => {
    const repo = await repoWithStylelint()
    await repo.write('src/a.css', 'a {\n  color: #ffffff;\n}\n')
    await repo.stage('src/a.css')
    const result = await repo.commit('feat: a')
    expect(result.status, result.output).toBe(0)
    expect(await repo.committed('src/a.css')).toBe('a {\n  color: #fff;\n}\n')
  })

  it('拦下修不了的问题', async () => {
    const repo = await repoWithStylelint()
    await repo.write('src/a.scss', 'a {\n  color: #ffz;\n}\n')
    await repo.stage('src/a.scss')
    const result = await repo.commit('feat: a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('stylelint'))
    expect(firstLine(result), result.raw).toContain('stylelint 检查未通过')
  })

  it('配置没给 .vue 指定 customSyntax：跳过 .vue，样式文件照常检查', async () => {
    const repo = await repoWithStylelint()
    await repo.write('src/App.vue', '<template><div /></template>\n')
    await repo.stage('src/App.vue')
    const passed = await repo.commit('feat: app')
    expect(passed.status, passed.output).toBe(0)

    await repo.write('src/App.vue', '<template><div /></template>\n<!-- x -->\n')
    await repo.write('src/a.css', 'a {\n  color: #ffz;\n}\n')
    await repo.stage('src/App.vue', 'src/a.css')
    const blocked = await repo.commit('feat: a')
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('stylelint'))
    expect(blocked.output).toContain('src/a.css')
    expect(blocked.output).not.toContain('App.vue')
  })

  it('没装 stylelint：跳过', async () => {
    const repo = await TempRepo.create({ tools: [] })
    await repo.write('src/a.css', 'a { color: #ffz; }\n')
    await repo.stage('src/a.css')
    const result = await repo.commit('feat: a')
    expect(result.status, result.output).toBe(0)
  })
})

describe('typecheck', () => {
  it('类型错误拦下提交；只检查改动的包和依赖它的包', async () => {
    const repo = await createWorkspace({ turbo: true })
    await repo.write('packages/a/src/index.ts', 'export const a = 1 // TYPE_ERROR\n')
    await repo.stage('packages/a/src/index.ts')
    const result = await repo.commit('feat: a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('typecheck'))
    expect(firstLine(result), result.raw).toBe('类型检查未通过，按下面的报错修改：')
    expect(await checkedPackages(repo)).not.toContain('c')
  })

  it('通过：检查修复、格式化后的内容', async () => {
    const repo = await createWorkspace({ turbo: false })
    await repo.write('packages/c/src/index.ts', 'export const c = {x:2}\n')
    await repo.stage('packages/c/src/index.ts')
    const result = await repo.commit('feat: c')
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repo)).toEqual(['c'])
    expect(await repo.committed('packages/c/src/index.ts')).toBe('export const c = { x: 2 };\n')
  })

  it('删除被依赖的文件也会检查依赖方', async () => {
    // 模拟「a 的文件被删后 b 报类型错误」：b 的 typecheck 发现 a 缺了 index.ts 时失败
    const repo = await createWorkspace({ scripts: { b: 'test -f ../a/src/index.ts' }, turbo: true })
    await repo.git('rm', '-q', 'packages/a/src/index.ts')
    const result = await repo.commit('refactor: 删除 a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('typecheck'))
    expect(await checkedPackages(repo)).toContain('b')
  })

  it('只改了 tsconfig / package.json 也会检查', async () => {
    const repo = await createWorkspace({ turbo: false })
    await repo.write('packages/c/tsconfig.json', '{}\n')
    await repo.stage('packages/c/tsconfig.json')
    const result = await repo.commit('chore: c')
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repo)).toEqual(['c'])
  })

  it.each([
    {
      label: '未暂存的改动',
      setup: (repo: TempRepo) => repo.write('packages/b/src/index.ts', 'TYPE_ERROR\n'),
    },
    {
      label: '未跟踪的文件',
      setup: (repo: TempRepo) => repo.write('packages/b/src/new.ts', 'TYPE_ERROR\n'),
    },
  ])('要检查的包（含依赖方）里有$label：拦下，结果不代表这次提交', async ({ setup }) => {
    const repo = await createWorkspace({ turbo: true })
    await repo.write('packages/a/src/index.ts', 'export const a = 2\n')
    await repo.stage('packages/a/src/index.ts')
    await setup(repo)
    const result = await repo.commit('feat: a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('typecheck'))
    expect(firstLine(result), result.raw).toBe(
      '要检查的包里有未暂存的改动或未跟踪的文件，类型检查的结果不代表这次提交：',
    )
  })

  it('不会被检查的包里有未暂存的改动：不影响', async () => {
    const repo = await createWorkspace({ turbo: false })
    await repo.write('packages/c/src/index.ts', 'export const c = 2\n')
    await repo.stage('packages/c/src/index.ts')
    await repo.write('packages/a/src/index.ts', 'TYPE_ERROR\n')
    const result = await repo.commit('feat: c')
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repo)).toEqual(['c'])
  })

  it('未暂存的类型错误不影响提交', async () => {
    const repo = await createWorkspace({ turbo: true })
    await repo.write('packages/c/src/index.ts', 'export const c = 2;\n')
    await repo.stage('packages/c/src/index.ts')
    await repo.write('packages/c/src/index.ts', 'export const c = 2 // TYPE_ERROR\n')
    const result = await repo.commit('feat: c')
    expect(result.status, result.output).toBe(0)
    expect(await repo.read('packages/c/src/index.ts')).toContain('TYPE_ERROR')
  })
})

describe('压缩产物不做 lint 和格式化（判定边界见 scripts.test.ts 的 is_minified）', () => {
  it('压缩产物原样提交；名字带 .prod. 的手写文件照常检查', async () => {
    // 能被 oxlint（debugger）、ESLint（no-console）、stylelint、Prettier 挑出问题的内容，压缩成一行（超过 500 个字符）
    const js = `debugger;console.log(1);var a={x:1};${'a.x=1;'.repeat(100)}\n`
    const css = `a{color:#ffz}${'b{color:red}'.repeat(50)}\n`
    const vendor: Record<string, string> = {
      'lib/vue.runtime.esm-browser.prod.js': js,
      'vendor/a.min.css': css,
      'vendor/a.min.scss': css,
      'vendor/chart.min.v4.cjs': js,
      'vendor/jquery.min.js': js,
    }
    const repo = await repoWithEslint()
    await repo.write('.stylelintrc.json', '{ "rules": { "color-no-invalid-hex": true } }\n')
    for (const [file, content] of Object.entries(vendor)) await repo.write(file, content)
    await repo.stage('.stylelintrc.json', ...Object.keys(vendor))
    const result = await repo.commit('chore: vendor')
    expect(result.status, result.output).toBe(0)
    for (const [file, content] of Object.entries(vendor)) {
      expect(await repo.committed(file)).toBe(content)
    }

    await repo.write('webpack.prod.js', 'debugger\n')
    await repo.stage('webpack.prod.js')
    const blocked = await repo.commit('feat: webpack')
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('oxlint'))
  })
})

describe('forbidden-files：完全由 glob 判定（doublestar：**/x 也匹配根目录）', () => {
  it.each([
    { files: ['.env'], blocked: true },
    { files: ['.env.local'], blocked: true },
    { files: ['apps/web/.env.production'], blocked: true },
    { files: ['dist/index.js'], blocked: true },
    { files: ['packages/ui/dist/a/index.js'], blocked: true },
    { files: ['.env.example', 'apps/web/.env.example'], blocked: false },
    { files: ['docs/distribution.md', 'src/dist.ts'], blocked: false },
    { files: ['.envrc', '.env-cmdrc', 'apps/web/.envrc.example'], blocked: false },
  ])('$files → blocked=$blocked', async ({ blocked, files }) => {
    const repo = await TempRepo.create()
    for (const file of files) await repo.write(file, 'A=1\n')
    await repo.stage(...files)
    const result = await repo.commit('chore: files')
    if (blocked) {
      expect(result.status, result.output).not.toBe(0)
      expect(result.output).toMatch(failedJob('forbidden-files'))
      expect(firstLine(result)).toBe(`不要提交环境变量文件或构建产物：${files[0]}`)
    } else {
      expect(result.status, result.output).toBe(0)
    }
  })

  it('同时暂存多个违规文件：每个文件一行，不重复', async () => {
    const repo = await TempRepo.create()
    await repo.write('.env', 'A=1\n')
    await repo.write('apps/web/.env', 'A=1\n')
    await repo.stage('.env', 'apps/web/.env')
    const result = await repo.commit('chore: env')
    expect(result.output.match(/不要提交环境变量文件或构建产物：\.env$/gm)).toHaveLength(1)
    expect(result.output).toContain('不要提交环境变量文件或构建产物：apps/web/.env')
  })
})

describe('risky-paths：关键路径由 glob 匹配', () => {
  /** 使用方在自己的 lefthook.yml 里加的关键路径（与本仓库根目录的 risky-paths-local 写法相同） */
  const LOCAL_PATHS = [
    DEFAULT_CONFIG.trimEnd(),
    '  jobs:',
    '    - name: risky-paths-local',
    '      glob:',
    "        - 'packages/hooks/{lefthook.yml,rules/**}'",
    '      run: sh node_modules/@ruleo/lefthook-config/src/scripts/risky-paths.sh check {staged_files}',
    '      fail_text: 需要人工确认',
    '',
  ].join('\n')

  it.each([
    'tsconfig.json',
    'apps/web/tsconfig.app.json',
    'eslint.config.mjs',
    'apps/web/eslint.config.ts',
    'packages/a/lefthook.yml',
    '.stylelintrc.json',
    '.prettierignore',
    'oxlint.config.ts',
  ])('通用关键路径 %s：agent 提交被拦下', async (file) => {
    const repo = await TempRepo.create()
    await repo.write(
      file,
      file.endsWith('.json')
        ? '{}\n'
        : file.endsWith('.yml')
          ? 'extends: []\n'
          : file.endsWith('ignore')
            ? 'dist\n'
            : 'export default []\n',
    )
    await repo.stage(file)
    const result = await repo.commit('chore: config', AGENT_ENV)
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('risky-paths'))
    expect(firstLine(result)).toBe('以下关键配置有改动，需要人工确认：')
  })

  it('使用方加的关键路径生效，同一个包里不在 glob 内的文件（如测试）不受影响', async () => {
    const repo = await TempRepo.create({ config: LOCAL_PATHS })
    await repo.write('packages/hooks/test/a.test.ts', 'it("a", () => {})\n')
    await repo.stage('packages/hooks/test/a.test.ts')
    const passed = await repo.commit('test: a', AGENT_ENV)
    expect(passed.status, passed.output).toBe(0)

    await repo.write('packages/hooks/rules/a.yml', 'pre-commit: {}\n')
    await repo.stage('packages/hooks/rules/a.yml')
    const blocked = await repo.commit('chore: rule', AGENT_ENV)
    expect(blocked.status).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('risky-paths-local'))
  })

  it('用户 approve 后 agent 再提交通过（一次确认对共享规则和使用方的 job 都有效）', async () => {
    const repo = await TempRepo.create({ config: LOCAL_PATHS })
    await repo.write('tsconfig.json', '{}\n')
    await repo.write('packages/hooks/rules/a.yml', 'pre-commit: {}\n')
    await repo.stage('tsconfig.json', 'packages/hooks/rules/a.yml')
    expect(await statusOf(repo.commit('chore: config', AGENT_ENV))).not.toBe(0)
    await repo.script('risky-paths', ['approve'])
    const result = await repo.commit('chore: config', AGENT_ENV)
    expect(result.status, result.output).toBe(0)
  })

  it('人提交：通过', async () => {
    const repo = await TempRepo.create()
    await repo.write('tsconfig.json', '{}\n')
    await repo.stage('tsconfig.json')
    const result = await repo.commit('chore: config')
    expect(result.status, result.output).toBe(0)
  })
})

describe('commit-msg', () => {
  it.each([
    { message: 'feat(web): 新增用户列表页', ok: true },
    { message: 'fix: a\n\n- 改动一\n- 改动二', ok: true },
  ])('通过：$message', async ({ message }) => {
    const repo = await TempRepo.create()
    const result = await repo.git('commit', '--allow-empty', '-m', message)
    expect(result.status, result.output).toBe(0)
  })

  it.each([
    {
      first: '不符合 Conventional Commits：update stuff',
      job: 'conventional-commits',
      message: 'update stuff',
    },
    {
      first: '不符合 Conventional Commits',
      job: 'conventional-commits',
      message: 'Feat: 大写的 type',
    },
    {
      first: '提交信息里不要加署名行',
      job: 'commit-no-co-author',
      message: 'fix: a\n\n- 改动一\n\nCo-Authored-By: X <x@example.com>',
    },
  ])('$job 拦下：$message', async ({ first, job, message }) => {
    const repo = await TempRepo.create()
    const result = await repo.git('commit', '--allow-empty', '-m', message)
    expect(result.status, result.output).not.toBe(0)
    expect(result.output, result.output).toMatch(failedJob(job))
    expect(firstLine(result), result.raw).toContain(first)
  })

  it('git commit -v 附带的 diff 不算提交信息', async () => {
    const repo = await TempRepo.create()
    await repo.write('a.ts', 'export const a = 1\n')
    await repo.stage('a.ts')
    const result = await repo.git('commit', '-v', '-m', 'feat: a')
    expect(result.status, result.output).toBe(0)
  })

  it('merge 提交跳过 Conventional Commits 检查', async () => {
    const repo = await TempRepo.create()
    await repo.git('checkout', '-q', '-b', 'topic')
    await repo.git('commit', '-q', '--allow-empty', '-m', 'feat: topic')
    await repo.git('checkout', '-q', 'main')
    await repo.git('commit', '-q', '--allow-empty', '-m', 'feat: main')
    const result = await repo.git('merge', '--no-ff', '--no-edit', 'topic')
    expect(result.status, result.output).toBe(0)
  })
})

describe('commit-body', () => {
  it.each([
    { message: 'fix: 小改动', ok: true },
    { message: 'feat: 多处改动\n\n- 新增 A\n- 修改 B', ok: true },
    { message: 'feat: 多处改动\n\n这次改动比较复杂，下面详细说明背景。\n- 新增 A', ok: false },
    { message: 'feat: 太多条\n\n- 1\n- 2\n- 3\n- 4\n- 5\n- 6', ok: false },
  ])('$message → $ok', async ({ message, ok }) => {
    const repo = await TempRepo.create()
    const result = await repo.git('commit', '--allow-empty', '-m', message)
    expect(result.status === 0, result.output).toBe(ok)
  })

  it('agent 被拦下时看到完整的写法要求', async () => {
    const repo = await TempRepo.create()
    const result = await repo.run(
      'git',
      ['commit', '--allow-empty', '-m', 'fix: a\n\n大段说明'],
      AGENT_ENV,
    )
    expect(result.status).not.toBe(0)
    expect(result.output).toMatch(failedJob('commit-body'))
    expect(result.output).toContain('简单改动只写一行标题')
  })
})

describe('lockfile', () => {
  /** 启用 lockfile 规则（默认配置为了速度关掉了它），并提交一份与 package.json 一致的 pnpm-lock.yaml */
  async function lockfileRepo(): Promise<TempRepo> {
    const repo = await TempRepo.create({
      config: 'extends:\n  - node_modules/@ruleo/lefthook-config/lefthook.yml\n',
    })
    await repo.run('pnpm', ['install', '--lockfile-only'])
    await repo.stage('pnpm-lock.yaml')
    await repo.commit('chore: lockfile', NO_HOOKS)
    return repo
  }

  it('改了 package.json 但依赖没变：通过', async () => {
    const repo = await lockfileRepo()
    await repo.write(
      'package.json',
      `${JSON.stringify({ description: '只改描述', name: 'consumer' }, undefined, 2)}\n`,
    )
    await repo.stage('package.json')
    const result = await repo.commit('chore: 更新描述')
    expect(result.status, result.output).toBe(0)
  })

  it('加了依赖但没更新 lockfile：拦下', async () => {
    const repo = await lockfileRepo()
    await repo.write(
      'package.json',
      `${JSON.stringify({ dependencies: { 'left-pad': '1.3.0' }, name: 'consumer' }, undefined, 2)}\n`,
    )
    await repo.stage('package.json')
    const result = await repo.commit('chore: 加依赖')
    expect(result.status).not.toBe(0)
    expect(result.output).toMatch(failedJob('lockfile'))
  })
})
