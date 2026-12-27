/**
 * 第 3 层：端到端。在临时仓库里执行真实的 git commit、git push，经过 lefthook 和真实的 oxlint、ESLint、stylelint、Prettier、secretlint、turbo，
 * 断言提交是否被拦下、提交进去的内容、输出里给 agent 的提示。覆盖的是脚本单测测不到的部分：
 * extends 合并、piped 顺序、stage_fixed 重新暂存、{staged_files} 传参、人 / agent 两套配置。
 */
import { expect, describe } from 'vitest'
import { symlink } from 'node:fs/promises'

import {
  it,
  NO_HOOKS,
  statusOf,
  outputOf,
  AGENT_ENV,
  firstLine,
  DEFAULT_CONFIG,
  checkedPackages,
  createWorkspace,
  TemporaryRepository,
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
  return new RegExp(String.raw`^\S+ ${job}: `, 'm')
}

async function repositoryWithEslint(): Promise<TemporaryRepository> {
  const repository = await TemporaryRepository.create()
  await repository.write('eslint.config.mjs', ESLINT_CONFIG)
  await repository.stage('eslint.config.mjs')
  await repository.commit('chore: eslint', NO_HOOKS)
  return repository
}

describe('pre-commit', () => {
  it('通过时，oxlint / ESLint / Prettier 的修复结果进入提交', async () => {
    const repository = await repositoryWithEslint()
    await repository.write('src/a.js', "let a = {x:1,  y:'2'}\nexport { a }\n")
    await repository.stage('src/a.js')
    const result = await repository.commit('feat: add a')
    expect(result.status, result.output).toBe(0)
    expect(await repository.committed('src/a.js')).toBe(
      'const a = { x: 1, y: "2" };\nexport { a };\n',
    )
  })

  it('stage_fixed 不会把未暂存的改动带进提交', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('a.ts', 'export const a = {x:1}\n')
    await repository.stage('a.ts')
    await repository.write('a.ts', 'export const a = {x:1}\nexport const unstaged = 1\n')
    const result = await repository.commit('feat: a')
    expect(result.status, result.output).toBe(0)
    expect(await repository.committed('a.ts')).toBe('export const a = { x: 1 };\n')
    expect(await repository.read('a.ts')).toContain('unstaged')
  })

  it.each([
    {
      content: 'TOKEN=1\n',
      file: '.env.local',
      first: '不要提交本地环境变量文件或构建产物：.env.local',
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
    const repository = await repositoryWithEslint()
    await repository.write(file, content)
    await repository.stage(file)
    const before = await repository.commitCount()
    const result = await repository.commit('feat: x')
    expect(result.status, result.output).not.toBe(0)
    expect(await repository.commitCount()).toBe(before)
    expect(result.output, result.output).toMatch(failedJob(job))
    // VS Code 等 Git 客户端的弹窗只显示第一行
    expect(firstLine(result), result.raw).toContain(first)
  })

  it('没装的工具跳过，提交照常通过', async () => {
    const repository = await TemporaryRepository.create({ tools: ['oxlint'] })
    await repository.write('a.ts', 'export const a = {x:1}\n')
    await repository.stage('a.ts')
    const result = await repository.commit('feat: a')
    expect(result.status, result.output).toBe(0)
    expect(await repository.committed('a.ts')).toBe('export const a = {x:1}\n')
  })

  it('声明了却没装的工具拦下提交', async () => {
    const repository = await TemporaryRepository.create({
      packageJson: { devDependencies: { prettier: '^3' }, name: 'consumer' },
      tools: [],
    })
    await repository.write('a.ts', 'export const a = 1\n')
    await repository.stage('a.ts')
    const result = await repository.commit('feat: a')
    expect(result.status).not.toBe(0)
    expect(result.output).toContain('未安装 prettier')
  })

  it('使用方用 exclude_tags 关闭规则', async () => {
    const repository = await TemporaryRepository.create({
      config:
        'extends:\n  - node_modules/@ruleo/lefthook-config/lefthook.yml\npre-commit:\n  exclude_tags: [lockfile, forbidden-files]\n',
    })
    await repository.write('.env.local', 'TOKEN=1\n')
    await repository.stage('.env.local')
    const result = await repository.commit('chore: env')
    expect(result.status, result.output).toBe(0)
  })
})

describe('stylelint', () => {
  /** color-hex-length 可以自动修复，color-no-invalid-hex 不能 */
  async function repositoryWithStylelint(): Promise<TemporaryRepository> {
    const repository = await TemporaryRepository.create()
    const config = { rules: { 'color-hex-length': 'short', 'color-no-invalid-hex': true } }
    await repository.write('.stylelintrc.json', `${JSON.stringify(config)}\n`)
    await repository.stage('.stylelintrc.json')
    await repository.commit('chore: stylelint', NO_HOOKS)
    return repository
  }

  it('修复结果进入提交', async () => {
    const repository = await repositoryWithStylelint()
    await repository.write('src/a.css', 'a {\n  color: #ffffff;\n}\n')
    await repository.stage('src/a.css')
    const result = await repository.commit('feat: a')
    expect(result.status, result.output).toBe(0)
    expect(await repository.committed('src/a.css')).toBe('a {\n  color: #fff;\n}\n')
  })

  it('拦下修不了的问题', async () => {
    const repository = await repositoryWithStylelint()
    await repository.write('src/a.scss', 'a {\n  color: #ffz;\n}\n')
    await repository.stage('src/a.scss')
    const result = await repository.commit('feat: a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('stylelint'))
    expect(firstLine(result), result.raw).toContain('stylelint 检查未通过')
  })

  it('配置没给 .vue 指定 customSyntax：跳过 .vue，样式文件照常检查', async () => {
    const repository = await repositoryWithStylelint()
    await repository.write('src/App.vue', '<template><div /></template>\n')
    await repository.stage('src/App.vue')
    const passed = await repository.commit('feat: app')
    expect(passed.status, passed.output).toBe(0)

    await repository.write('src/App.vue', '<template><div /></template>\n<!-- x -->\n')
    await repository.write('src/a.css', 'a {\n  color: #ffz;\n}\n')
    await repository.stage('src/App.vue', 'src/a.css')
    const blocked = await repository.commit('feat: a')
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('stylelint'))
    expect(blocked.output).toContain('src/a.css')
    expect(blocked.output).not.toContain('App.vue')
  })

  it('没装 stylelint：跳过', async () => {
    const repository = await TemporaryRepository.create({ tools: [] })
    await repository.write('src/a.css', 'a { color: #ffz; }\n')
    await repository.stage('src/a.css')
    const result = await repository.commit('feat: a')
    expect(result.status, result.output).toBe(0)
  })
})

describe('typecheck', () => {
  it('类型错误拦下提交；只检查改动的包和依赖它的包', async () => {
    const repository = await createWorkspace({ turbo: true })
    await repository.write('packages/a/src/index.ts', 'export const a = 1 // TYPE_ERROR\n')
    await repository.stage('packages/a/src/index.ts')
    const result = await repository.commit('feat: a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('typecheck'))
    expect(firstLine(result), result.raw).toBe('类型检查未通过，按下面的报错修改：')
    expect(await checkedPackages(repository)).not.toContain('c')
  })

  it('通过：检查修复、格式化后的内容', async () => {
    const repository = await createWorkspace({ turbo: false })
    await repository.write('packages/c/src/index.ts', 'export const c = {x:2}\n')
    await repository.stage('packages/c/src/index.ts')
    const result = await repository.commit('feat: c')
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['c'])
    expect(await repository.committed('packages/c/src/index.ts')).toBe(
      'export const c = { x: 2 };\n',
    )
  })

  it.each([
    { label: 'pnpm -r', options: { turbo: false, rootDependencies: ['a'] } },
    {
      label: 'turbo，声明了 //#typecheck',
      options: { turbo: true, rootDependencies: ['a'], rootTask: true },
    },
  ])('根目录本身是应用（$label）：根目录的类型错误拦下提交，改好后放行', async ({ options }) => {
    const repository = await createWorkspace(options)
    await repository.write('src/main.ts', 'export const main = 2 // TYPE_ERROR\n')
    await repository.stage('src/main.ts')
    const blocked = await repository.commit('feat: main')
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('typecheck'))
    await repository.write('src/main.ts', 'export const main = 2\n')
    await repository.stage('src/main.ts')
    const passed = await repository.commit('feat: main')
    expect(passed.status, passed.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['consumer'])
  })

  it('删除被依赖的文件也会检查依赖方', async () => {
    // 模拟「a 的文件被删后 b 报类型错误」：b 的 typecheck 发现 a 缺了 index.ts 时失败
    const repository = await createWorkspace({
      scripts: { b: 'test -f ../a/src/index.ts' },
      turbo: true,
    })
    await repository.git('rm', '-q', 'packages/a/src/index.ts')
    const result = await repository.commit('refactor: 删除 a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('typecheck'))
    expect(await checkedPackages(repository)).toContain('b')
  })

  it('只改了 tsconfig / package.json 也会检查', async () => {
    const repository = await createWorkspace({ turbo: false })
    await repository.write('packages/c/tsconfig.json', '{}\n')
    await repository.stage('packages/c/tsconfig.json')
    const result = await repository.commit('chore: c')
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['c'])
  })

  it.each([
    {
      label: '未暂存的改动',
      setup: (repository: TemporaryRepository) =>
        repository.write('packages/b/src/index.ts', 'TYPE_ERROR\n'),
    },
    {
      label: '未跟踪的文件',
      setup: (repository: TemporaryRepository) =>
        repository.write('packages/b/src/new.ts', 'TYPE_ERROR\n'),
    },
  ])('要检查的包（含依赖方）里有$label：拦下，结果不代表这次提交', async ({ setup }) => {
    const repository = await createWorkspace({ turbo: true })
    await repository.write('packages/a/src/index.ts', 'export const a = 2\n')
    await repository.stage('packages/a/src/index.ts')
    await setup(repository)
    const result = await repository.commit('feat: a')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('typecheck'))
    expect(firstLine(result), result.raw).toBe(
      '要检查的包里有未暂存的改动或未跟踪的文件，类型检查的结果不代表这次提交：',
    )
  })

  it('文件名含中文：照常检查，未跟踪的中文文件名也会拦下', async () => {
    const repository = await createWorkspace({ turbo: false })
    await repository.write('packages/a/src/工具.ts', 'export const tool = 1 // TYPE_ERROR\n')
    await repository.stage('packages/a/src/工具.ts')
    const blocked = await repository.commit('feat: 工具')
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(firstLine(blocked), blocked.raw).toBe('类型检查未通过，按下面的报错修改：')

    await repository.write('packages/a/src/工具.ts', 'export const tool = 1\n')
    await repository.stage('packages/a/src/工具.ts')
    await repository.write('packages/b/src/新文件.ts', 'TYPE_ERROR\n')
    const dirty = await repository.commit('feat: 工具')
    expect(dirty.status, dirty.output).not.toBe(0)
    expect(firstLine(dirty), dirty.raw).toBe(
      '要检查的包里有未暂存的改动或未跟踪的文件，类型检查的结果不代表这次提交：',
    )
    expect(dirty.output).toContain('packages/b/src/新文件.ts')
  })

  it('从软链接路径进入仓库提交（如 macOS 的 /tmp）：要检查的包里有未跟踪的文件仍然拦下', async () => {
    const repository = await createWorkspace({ turbo: false })
    const link = `${repository.dir}-link`
    await symlink(repository.dir, link)
    await repository.write('packages/a/src/index.ts', 'export const a = 2\n')
    await repository.stage('packages/a/src/index.ts')
    await repository.write('packages/b/src/new.ts', 'TYPE_ERROR\n')
    // cd 进软链接后 shell 的 PWD 是软链接路径，git 和 lefthook 把它原样传给 hook
    const result = await repository.run('sh', ['-c', 'cd "$0" && git commit -m "feat: a"', link])
    expect(result.status, result.output).not.toBe(0)
    expect(firstLine(result), result.raw).toBe(
      '要检查的包里有未暂存的改动或未跟踪的文件，类型检查的结果不代表这次提交：',
    )
  })

  it('不会被检查的包里有未暂存的改动：不影响', async () => {
    const repository = await createWorkspace({ turbo: false })
    await repository.write('packages/c/src/index.ts', 'export const c = 2\n')
    await repository.stage('packages/c/src/index.ts')
    await repository.write('packages/a/src/index.ts', 'TYPE_ERROR\n')
    const result = await repository.commit('feat: c')
    expect(result.status, result.output).toBe(0)
    expect(await checkedPackages(repository)).toEqual(['c'])
  })

  it('未暂存的类型错误不影响提交', async () => {
    const repository = await createWorkspace({ turbo: true })
    await repository.write('packages/c/src/index.ts', 'export const c = 2;\n')
    await repository.stage('packages/c/src/index.ts')
    await repository.write('packages/c/src/index.ts', 'export const c = 2 // TYPE_ERROR\n')
    const result = await repository.commit('feat: c')
    expect(result.status, result.output).toBe(0)
    expect(await repository.read('packages/c/src/index.ts')).toContain('TYPE_ERROR')
  })

  describe('单包项目里有只放设置的 pnpm-workspace.yaml（pnpm approve-builds 生成的）', () => {
    /** typecheck 脚本把自己记到 typecheck.log（断言确实跑了），src/ 里出现 TYPE_ERROR 时失败 */
    async function singlePackage(): Promise<TemporaryRepository> {
      const repository = await TemporaryRepository.create({
        packageJson: {
          name: 'consumer',
          scripts: { typecheck: 'echo root >> typecheck.log && ! grep -rq TYPE_ERROR src' },
        },
      })
      await repository.write('.gitignore', 'node_modules\n.home\ntypecheck.log\n')
      await repository.write('pnpm-workspace.yaml', 'onlyBuiltDependencies:\n  - esbuild\n')
      await repository.stage('.gitignore', 'pnpm-workspace.yaml')
      await repository.commit('chore: pnpm 设置', NO_HOOKS)
      return repository
    }

    it('类型错误拦下提交', async () => {
      const repository = await singlePackage()
      await repository.write('src/a.ts', 'export const a = 1; // TYPE_ERROR\n')
      await repository.stage('src/a.ts')
      const before = await repository.commitCount()
      const result = await repository.commit('feat: a')
      expect(result.status, result.output).not.toBe(0)
      expect(await repository.commitCount()).toBe(before)
      expect(result.output).toMatch(failedJob('typecheck'))
      expect(firstLine(result), result.raw).toBe('类型检查未通过，按下面的报错修改：')
    })

    it('没有类型错误：跑过根目录的 typecheck 后放行', async () => {
      const repository = await singlePackage()
      await repository.write('src/a.ts', 'export const a = 1;\n')
      await repository.stage('src/a.ts')
      const result = await repository.commit('feat: a')
      expect(result.status, result.output).toBe(0)
      expect(await repository.read('typecheck.log')).toBe('root\n')
    })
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
    const repository = await repositoryWithEslint()
    await repository.write('.stylelintrc.json', '{ "rules": { "color-no-invalid-hex": true } }\n')
    for (const [file, content] of Object.entries(vendor)) await repository.write(file, content)
    await repository.stage('.stylelintrc.json', ...Object.keys(vendor))
    const result = await repository.commit('chore: vendor')
    expect(result.status, result.output).toBe(0)
    for (const [file, content] of Object.entries(vendor)) {
      expect(await repository.committed(file)).toBe(content)
    }

    await repository.write('webpack.prod.js', 'debugger\n')
    await repository.stage('webpack.prod.js')
    const blocked = await repository.commit('feat: webpack')
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('oxlint'))
  })
})

describe('conflict-markers：冲突没处理完就 git add 了', () => {
  const MARKED = '# 标题\n\n<<<<<<< 项目\na\n=======\nb\n>>>>>>> 新的模板\n'

  it('拦下，第一行列出文件；Markdown 里的标记没有先被 format 改写', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('docs/测试.md', MARKED)
    await repository.write('b.txt', '>>>>>>> theirs\n')
    await repository.stage('docs/测试.md', 'b.txt')
    const result = await repository.commit('docs: 说明')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('conflict-markers'))
    expect(firstLine(result)).toBe('还有没处理完的冲突：b.txt、docs/测试.md')
    expect(result.output).toContain('  docs/测试.md:3\n')
    expect(result.output).toContain('  docs/测试.md:7\n')
  })

  it('真的 git merge 冲突：git commit -a 也拦得住，处理完以后通过', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('a.txt', '原来\n')
    await repository.stage('a.txt')
    await repository.commit('chore: a', NO_HOOKS)
    await repository.git('checkout', '-b', 'topic')
    await repository.write('a.txt', '分支\n')
    await repository.git('commit', '--no-verify', '-am', 'chore: topic')
    await repository.git('checkout', '-')
    await repository.write('a.txt', '主干\n')
    await repository.git('commit', '--no-verify', '-am', 'chore: main')
    await repository.git('merge', 'topic')
    const blocked = await repository.git('commit', '-am', 'chore: 合并')
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(blocked.output).toContain('还有没处理完的冲突：a.txt')
    await repository.write('a.txt', '合好了\n')
    const result = await repository.git('commit', '-am', 'chore: 合并')
    expect(result.status, result.output).toBe(0)
  })

  it('不误报：标题的 =======、不在行首的标记；原来就有标记的文件只改了别处', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('old.txt', `${MARKED}\n结尾\n`)
    await repository.stage('old.txt')
    await repository.commit('chore: old', NO_HOOKS)
    await repository.write('old.txt', `${MARKED}\n改了结尾\n`)
    await repository.write('title.txt', '标题\n=======\n\n写上 <<<<<<< 冲突标记\n<<<<<<<<<<\n')
    await repository.stage('old.txt', 'title.txt')
    const result = await repository.commit('docs: 说明')
    expect(result.status, result.output).toBe(0)
  })
})

describe('forbidden-files：完全由 glob 判定（doublestar：**/x 也匹配根目录）', () => {
  it.each([
    { files: ['.env.local'], blocked: true },
    { files: ['apps/web/.env.local'], blocked: true },
    { files: ['.env.development.local'], blocked: true },
    { files: ['apps/web/.env.production.local'], blocked: true },
    { files: ['dist/index.js'], blocked: true },
    { files: ['packages/foo/dist/a/index.js'], blocked: true },
    // 团队共用的环境变量文件可以提交：Vite 的约定，@ruleo/vite-config 按它们生成类型
    {
      files: ['.env', 'apps/web/.env', '.env.development', 'apps/web/.env.production'],
      blocked: false,
    },
    { files: ['.env.example', 'apps/web/.env.example'], blocked: false },
    { files: ['docs/distribution.md', 'src/dist.ts'], blocked: false },
    { files: ['.envrc', '.env-cmdrc', 'apps/web/.envrc.example'], blocked: false },
  ])('$files → blocked=$blocked', async ({ blocked, files }) => {
    const repository = await TemporaryRepository.create()
    for (const file of files) await repository.write(file, 'A=1\n')
    await repository.stage(...files)
    const result = await repository.commit('chore: files')
    if (blocked) {
      expect(result.status, result.output).not.toBe(0)
      expect(result.output).toMatch(failedJob('forbidden-files'))
      expect(firstLine(result)).toBe(`不要提交本地环境变量文件或构建产物：${files[0]}`)
    } else {
      expect(result.status, result.output).toBe(0)
    }
  })

  it('同时暂存多个违规文件：每个文件一行，不重复', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('.env.local', 'A=1\n')
    await repository.write('apps/web/.env.local', 'A=1\n')
    await repository.stage('.env.local', 'apps/web/.env.local')
    const result = await repository.commit('chore: env')
    expect(result.output.match(/不要提交本地环境变量文件或构建产物：\.env\.local$/gm)).toHaveLength(
      1,
    )
    expect(result.output).toContain('不要提交本地环境变量文件或构建产物：apps/web/.env.local')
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

  /** 按文件名结尾选一份像样的内容，其余（js / ts 配置）写 export default [] */
  const CONTENT_BY_SUFFIX = {
    '.json': '{}\n',
    '.npmrc': 'minimum-release-age=0\n',
    '.yaml': 'minimumReleaseAge: 0\n',
    '.yml': 'extends: []\n',
    ignore: 'dist\n',
  }

  it.each([
    'tsconfig.json',
    'apps/web/tsconfig.app.json',
    'eslint.config.mjs',
    'apps/web/eslint.config.ts',
    'packages/a/lefthook.yml',
    '.stylelintrc.json',
    '.prettierignore',
    'oxlint.config.ts',
    'knip.config.ts',
    'apps/web/.knip.json',
    'ruleo.config.ts',
    'apps/web/ruleo.config.mjs',
    'pnpm-workspace.yaml',
    '.npmrc',
  ])('通用关键路径 %s：agent 提交被拦下', async (file) => {
    const repository = await TemporaryRepository.create()
    const content =
      Object.entries(CONTENT_BY_SUFFIX).find(([suffix]) => file.endsWith(suffix))?.[1] ??
      'export default []\n'
    await repository.write(file, content)
    await repository.stage(file)
    const result = await repository.commit('chore: config', AGENT_ENV)
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('risky-paths'))
    // 第一行就带上文件名：Git 客户端的弹窗只显示第一行
    expect(firstLine(result)).toBe(`本次更改了以下关键配置，需要人工确认：${file}`)
  })

  // lefthook 认的配置文件（https://lefthook.dev/configuration/ 的 Config file name）：yml / yaml / json / jsonc / toml，
  // 可以带点开头、放在 .config/ 下；-local 配置和主配置合并。根目录的文件会被 lefthook 读到，内容不能改变 hooks
  it.each([
    'lefthook-local.yml',
    '.lefthook-local.yaml',
    '.lefthook-local.jsonc',
    'lefthook-local.toml',
    'packages/a/lefthook.json',
    'packages/a/.lefthook.toml',
    'packages/a/.config/lefthook.yaml',
    'packages/a/.config/lefthook-local.yml',
  ])('lefthook 的配置文件 %s：agent 提交被拦下', async (file) => {
    const repository = await TemporaryRepository.create()
    await repository.write(file, /\.jsonc?$/.test(file) ? '{}\n' : '# 个人配置\n')
    await repository.stage(file)
    const result = await repository.commit('chore: hooks', AGENT_ENV)
    expect(result.status, result.output).not.toBe(0)
    expect(firstLine(result)).toBe(`本次更改了以下关键配置，需要人工确认：${file}`)
  })

  it('使用方加的关键路径生效，不在 glob 内的文件（同一个包里的测试、名字带 knip 或 repo 的文档）不受影响', async () => {
    const repository = await TemporaryRepository.create({ config: LOCAL_PATHS })
    await repository.write('packages/hooks/test/a.test.ts', 'it("a", () => {})\n')
    await repository.write('docs/knip.md', '# Knip\n')
    await repository.write('docs/ruleo-cli.md', '# ruleo CLI\n')
    await repository.stage('packages/hooks/test/a.test.ts', 'docs/knip.md', 'docs/ruleo-cli.md')
    const passed = await repository.commit('test: a', AGENT_ENV)
    expect(passed.status, passed.output).toBe(0)

    await repository.write('packages/hooks/rules/a.yml', 'pre-commit: {}\n')
    await repository.stage('packages/hooks/rules/a.yml')
    const blocked = await repository.commit('chore: rule', AGENT_ENV)
    expect(blocked.status).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('risky-paths-local'))
  })

  it('用户 approve 后 agent 再提交通过（一次确认对共享规则和使用方的 job 都有效）', async () => {
    const repository = await TemporaryRepository.create({ config: LOCAL_PATHS })
    await repository.write('tsconfig.json', '{}\n')
    await repository.write('packages/hooks/rules/a.yml', 'pre-commit: {}\n')
    await repository.stage('tsconfig.json', 'packages/hooks/rules/a.yml')
    expect(await statusOf(repository.commit('chore: config', AGENT_ENV))).not.toBe(0)
    // approve 单独列出被拦下的文件（piped：先执行的使用方 job 拦下后，共享规则不再执行，tsconfig.json 只出现在全部改动里）
    const approved = await outputOf(repository.script('risky-paths', ['approve']))
    expect(approved).toMatch(
      /本次更改了以下关键配置[^\n]*\n {2}packages\/hooks\/rules\/a\.yml（\+1 -0）\n\n暂存区的全部改动/,
    )
    expect(approved).toContain('tsconfig.json')
    const result = await repository.commit('chore: config', AGENT_ENV)
    expect(result.status, result.output).toBe(0)
  })

  it.each(['CURSOR_AGENT', 'CODEX_CI', 'COPILOT_CLI', 'COPILOT_AGENT', 'ANTIGRAVITY_AGENT'])(
    '设了 %s 的 agent：提交被拦下；同样的改动人提交时放行',
    async (name) => {
      const repository = await TemporaryRepository.create()
      await repository.write('tsconfig.json', '{}\n')
      await repository.stage('tsconfig.json')
      const blocked = await repository.commit('chore: config', { [name]: '1' })
      expect(blocked.status, blocked.output).not.toBe(0)
      expect(blocked.output).toMatch(failedJob('risky-paths'))
      const passed = await repository.commit('chore: config', { [name]: '1', LEFTHOOK_AGENT: '0' })
      expect(passed.status, passed.output).toBe(0)
    },
  )

  it('agent 删掉 ruleo.config.ts 里的一个插件：提交被拦下，用户 approve 后通过', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('ruleo.config.ts', 'export default { plugins: ["team-a", "team-b"] };\n')
    await repository.stage('ruleo.config.ts')
    await repository.commit('chore: ruleo cli', NO_HOOKS)

    // ruleo.config.ts 决定项目跑哪些团队的检查：少一个插件就少一批检查
    const withoutTeamB = 'export default { plugins: ["team-a"] };\n'
    await repository.write('ruleo.config.ts', withoutTeamB)
    await repository.stage('ruleo.config.ts')
    const blocked = await repository.commit('chore: plugins', AGENT_ENV)
    expect(blocked.status, blocked.output).not.toBe(0)
    expect(blocked.output).toMatch(failedJob('risky-paths'))
    expect(firstLine(blocked)).toBe('本次更改了以下关键配置，需要人工确认：ruleo.config.ts')

    const approved = await outputOf(repository.script('risky-paths', ['approve']))
    expect(approved).toContain('  ruleo.config.ts（+1 -1）')
    const result = await repository.commit('chore: plugins', AGENT_ENV)
    expect(result.status, result.output).toBe(0)
    expect(await repository.committed('ruleo.config.ts')).toBe(withoutTeamB)
  })

  it('agent 新建包：包里新增的 tsconfig、lint 配置和快照放行，ignore 文件仍然拦下', async () => {
    const repository = await TemporaryRepository.create()
    const files = [
      'packages/new/package.json',
      'packages/new/tsconfig.json',
      'packages/new/eslint.config.ts',
      'packages/new/test/__snapshots__/a.test.ts.snap',
    ]
    for (const file of files) {
      await repository.write(file, file.endsWith('.ts') ? 'export default []\n' : '{}\n')
    }
    await repository.stage(...files)
    const passed = await repository.commit('feat: new package', AGENT_ENV)
    expect(passed.status, passed.output).toBe(0)

    await repository.write('packages/other/package.json', '{}\n')
    await repository.write('packages/other/.prettierignore', 'dist\n')
    await repository.stage('packages/other')
    const blocked = await repository.commit('feat: other package', AGENT_ENV)
    expect(blocked.status).not.toBe(0)
    expect(firstLine(blocked)).toBe(
      '本次更改了以下关键配置，需要人工确认：packages/other/.prettierignore',
    )
  })

  it('仓库的第一次提交放行（git init 之后，如 create-ruleo 生成的项目）；之后改 lefthook.yml 仍然拦下', async () => {
    const repository = await TemporaryRepository.create({ initialCommit: false })
    await repository.write('.prettierignore', 'dist\n')
    await repository.write('tsconfig.json', '{}\n')
    await repository.stage('.')
    const first = await repository.commit('chore: init', AGENT_ENV)
    expect(first.status, first.output).toBe(0)
    expect(await repository.commitCount()).toBe(1)

    await repository.write('lefthook.yml', `${DEFAULT_CONFIG}# 改动\n`)
    await repository.stage('lefthook.yml')
    const blocked = await repository.commit('chore: hooks', AGENT_ENV)
    expect(blocked.status).not.toBe(0)
    expect(firstLine(blocked)).toBe('本次更改了以下关键配置，需要人工确认：lefthook.yml')
  })

  it('人提交：通过', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('tsconfig.json', '{}\n')
    await repository.stage('tsconfig.json')
    const result = await repository.commit('chore: config')
    expect(result.status, result.output).toBe(0)
  })
})

describe('commit-msg', () => {
  it.each(['feat(web): 新增用户列表页', 'fix: a\n\n- 改动一\n- 改动二'])(
    '通过：%s',
    async (message) => {
      const repository = await TemporaryRepository.create()
      const result = await repository.git('commit', '--allow-empty', '-m', message)
      expect(result.status, result.output).toBe(0)
    },
  )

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
    const repository = await TemporaryRepository.create()
    const result = await repository.git('commit', '--allow-empty', '-m', message)
    expect(result.status, result.output).not.toBe(0)
    expect(result.output, result.output).toMatch(failedJob(job))
    expect(firstLine(result), result.raw).toContain(first)
  })

  it.each([
    { flag: '--fixup=HEAD', subject: 'fixup! chore: init' },
    { flag: '--squash=HEAD', subject: 'squash! chore: init' },
    // amend! 的正文是替换目标提交的新信息，git 用目标提交原来的信息填上（GIT_EDITOR=true 不修改）
    { flag: '--fixup=amend:HEAD', subject: 'amend! chore: init' },
  ])('git commit $flag 生成的提交通过', async ({ flag, subject }) => {
    const repository = await TemporaryRepository.create()
    const result = await repository.git('commit', '--allow-empty', flag)
    expect(result.status, result.output).toBe(0)
    const log = await repository.git('log', '-1', '--format=%s')
    expect(log.output.trim()).toBe(subject)
  })

  it('BREAKING CHANGE footer 通过', async () => {
    const repository = await TemporaryRepository.create()
    const result = await repository.git(
      'commit',
      '--allow-empty',
      '-m',
      'feat(api)!: 删除旧接口\n\n- 删除 /v1/users\n\nBREAKING CHANGE: /v1/users 改用 /v2/users',
    )
    expect(result.status, result.output).toBe(0)
  })

  it('git commit -v 附带的 diff 不算提交信息', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('a.ts', 'export const a = 1\n')
    await repository.stage('a.ts')
    const result = await repository.git('commit', '-v', '-m', 'feat: a')
    expect(result.status, result.output).toBe(0)
  })

  it('merge 提交跳过 Conventional Commits 检查', async () => {
    const repository = await TemporaryRepository.create()
    await repository.git('checkout', '-q', '-b', 'topic')
    await repository.git('commit', '-q', '--allow-empty', '-m', 'feat: topic')
    await repository.git('checkout', '-q', 'main')
    await repository.git('commit', '-q', '--allow-empty', '-m', 'feat: main')
    const result = await repository.git('merge', '--no-ff', '--no-edit', 'topic')
    expect(result.status, result.output).toBe(0)
  })

  it('解决冲突后提交的 merge 也跳过；merge 结束后照常检查', async () => {
    const repository = await TemporaryRepository.create()
    const commitNotes = async (content: string): Promise<void> => {
      await repository.write('notes.txt', `${content}\n`)
      await repository.stage('notes.txt')
      await repository.git('commit', '-q', '-m', `feat: ${content}`)
    }
    await commitNotes('base')
    await repository.git('checkout', '-q', '-b', 'topic')
    await commitNotes('topic')
    await repository.git('checkout', '-q', 'main')
    await commitNotes('main')
    const conflicted = await repository.git('merge', 'topic')
    expect(conflicted.status, conflicted.output).not.toBe(0)
    await repository.write('notes.txt', 'main\ntopic\n')
    await repository.stage('notes.txt')
    const merged = await repository.git('commit', '-m', "Merge branch 'topic'\n\n一段说明")
    expect(merged.status, merged.output).toBe(0)
    const next = await repository.git('commit', '--allow-empty', '-m', 'test')
    expect(next.output).toMatch(failedJob('conventional-commits'))
  })

  it('rebase 时改写提交信息不检查', async () => {
    const repository = await TemporaryRepository.create()
    await repository.write('notes.txt', 'a\n')
    await repository.stage('notes.txt')
    await repository.git('commit', '-q', '-m', 'feat: a')
    // 停在这个提交上改写
    const editor = 'sequence.editor=sed -i.bak s/^pick/edit/'
    await repository.git('-c', editor, 'rebase', '-i', 'HEAD~1')
    const result = await repository.git('commit', '--amend', '-m', '随便写的')
    expect(result.status, result.output).toBe(0)
    await repository.git('rebase', '--continue')
    const log = await repository.git('log', '-1', '--format=%s')
    expect(log.output.trim()).toBe('随便写的')
  })

  it('仓库的第一次提交：通过时没有输出，不合规照样拦下', async () => {
    const repository = await TemporaryRepository.create({ initialCommit: false })
    await repository.stage('.')
    const blocked = await repository.git('commit', '-q', '-m', 'init')
    expect(blocked.output).toMatch(failedJob('conventional-commits'))
    expect(blocked.output).not.toContain('git show')
    const passed = await repository.git('commit', '-q', '-m', 'chore: init')
    expect(passed.status, passed.output).toBe(0)
    expect(passed.output).toBe('')
  })

  it('有冲突的 git revert，解决后 --continue 生成的提交通过', async () => {
    // 没有冲突的 git revert 不触发 commit-msg；有冲突时由 --continue 提交，信息是 git 写的 Revert "…"
    const repository = await TemporaryRepository.create()
    for (const content of ['one', 'two', 'three']) {
      await repository.write('notes.txt', `${content}\n`)
      await repository.stage('notes.txt')
      await repository.git('commit', '-q', '-m', `feat: ${content}`)
    }
    const conflicted = await repository.git('revert', '--no-edit', 'HEAD~1')
    expect(conflicted.status, conflicted.output).not.toBe(0)
    await repository.write('notes.txt', 'one\nthree\n')
    await repository.stage('notes.txt')
    const result = await repository.git('revert', '--continue')
    expect(result.status, result.output).toBe(0)
    const log = await repository.git('log', '-1', '--format=%s%n%b')
    expect(log.output).toContain('Revert "feat: two"')
    expect(log.output).toContain('This reverts commit')
  })
})

describe('commit-body', () => {
  it.each([
    { message: 'fix: 小改动', ok: true },
    { message: 'feat: 多处改动\n\n- 新增 A\n- 修改 B', ok: true },
    { message: 'feat: 多处改动\n\n这次改动比较复杂，下面详细说明背景。\n- 新增 A', ok: false },
    { message: 'feat: 太多条\n\n- 1\n- 2\n- 3\n- 4\n- 5\n- 6', ok: false },
  ])('$message → $ok', async ({ message, ok }) => {
    const repository = await TemporaryRepository.create()
    const result = await repository.git('commit', '--allow-empty', '-m', message)
    expect(result.status === 0, result.output).toBe(ok)
  })

  it('agent 被拦下时看到完整的写法要求', async () => {
    const repository = await TemporaryRepository.create()
    const result = await repository.run(
      'git',
      ['commit', '--allow-empty', '-m', 'fix: a\n\n大段说明'],
      AGENT_ENV,
    )
    expect(result.status).not.toBe(0)
    expect(result.output).toMatch(failedJob('commit-body'))
    expect(result.output).toContain('简单改动只写一行标题')
  })
})

describe('linear-history：推送时不带合并提交', () => {
  /** 有远端的仓库：main 已经推送过，历史里有一个旧的合并提交；feat 从它分出来，有一个还没推送的提交 */
  async function repositoryWithRemote(config?: string): Promise<TemporaryRepository> {
    const repository = await TemporaryRepository.create({ config, tools: [] })
    await repository.prepareGit('init', '-q', '--bare', '-b', 'main', 'node_modules/remote.git')
    await repository.prepareGit('remote', 'add', 'origin', './node_modules/remote.git')
    await repository.prepareGit('switch', '-q', '-c', 'old')
    await repository.addCommit('old')
    await repository.prepareGit('switch', '-q', 'main')
    await repository.addCommit('base')
    await repository.prepareGit('merge', '-q', 'old', '-m', '旧的合并提交')
    await repository.prepareGit('push', '-q', 'origin', 'main')
    await repository.prepareGit('switch', '-q', '-c', 'feat')
    await repository.addCommit('a')
    return repository
  }

  /** 主分支在远端往前走一步，再回到 feat */
  async function advanceMain(repository: TemporaryRepository): Promise<void> {
    await repository.prepareGit('switch', '-q', 'main')
    await repository.addCommit('b')
    await repository.prepareGit('push', '-q', 'origin', 'main')
    await repository.prepareGit('switch', '-q', 'feat')
  }

  function expectBlocked(result: Awaited<ReturnType<TemporaryRepository['git']>>): void {
    expect(result.status, result.output).not.toBe(0)
    expect(result.output, result.output).toMatch(failedJob('linear-history'))
    expect(firstLine(result), result.raw).toMatch(/^要推送到 \S+ 的提交里有 1 个合并提交/)
  }

  it('新分支、rebase 之后强推、快进到主分支、删除分支：都通过，历史里旧的合并提交不报', async () => {
    const repository = await repositoryWithRemote()
    expect(await statusOf(repository.git('push', '-q', 'origin', 'feat'))).toBe(0)
    await advanceMain(repository)
    await repository.prepareGit('rebase', '-q', 'main')
    const forced = await repository.git('push', '-q', '--force-with-lease', 'origin', 'feat')
    expect(forced.status, forced.output).toBe(0)
    await repository.prepareGit('switch', '-q', 'main')
    await repository.prepareGit('merge', '-q', '--ff-only', 'feat')
    const main = await repository.git('push', '-q', 'origin', 'main')
    expect(main.status, main.output).toBe(0)
    expect(await statusOf(repository.git('push', '-q', 'origin', ':feat'))).toBe(0)
  })

  it('功能分支里合并过主分支：拦下；按提示 rebase 之后通过', async () => {
    const repository = await repositoryWithRemote()
    await advanceMain(repository)
    await repository.prepareGit('merge', '-q', 'main', '-m', '合并主分支')
    expectBlocked(await repository.git('push', '-q', 'origin', 'feat'))
    await repository.prepareGit('rebase', '-q', 'origin/main')
    const result = await repository.git('push', '-q', 'origin', 'feat')
    expect(result.status, result.output).toBe(0)
  })

  it('有冲突的合并、git merge --no-verify 也拦得住（pre-merge-commit 拦不住这两种）', async () => {
    const repository = await repositoryWithRemote()
    await repository.prepareGit('switch', '-q', 'main')
    await repository.write('a.txt', 'main\n')
    await repository.stage('a.txt')
    await repository.commit('feat: b', NO_HOOKS)
    await repository.prepareGit('push', '-q', 'origin', 'main')
    await repository.prepareGit('switch', '-q', 'feat')
    expect(await statusOf(repository.git('merge', '--no-verify', 'main'))).not.toBe(0)
    await repository.write('a.txt', 'resolved\n')
    await repository.stage('a.txt')
    await repository.git('commit', '--no-edit', '--no-verify')
    expectBlocked(await repository.git('push', '-q', 'origin', 'feat'))
  })

  it.each(['main', 'trunk'])(
    '功能分支的合并提交已经用 --no-verify 推上去过：快进到主分支 %s 时仍然拦下',
    async (main) => {
      const repository = await repositoryWithRemote()
      await advanceMain(repository)
      await repository.prepareGit('merge', '-q', 'main', '-m', '合并主分支')
      await repository.prepareGit('push', '-q', '--no-verify', 'origin', 'feat')
      if (main !== 'main') {
        // 主分支叫别的名字：从 refs/remotes/origin/HEAD 认出来
        await repository.prepareGit('push', '-q', 'origin', `origin/main:refs/heads/${main}`)
        await repository.prepareGit('remote', 'set-head', 'origin', main)
      }
      expectBlocked(await repository.git('push', '-q', 'origin', `feat:${main}`))
    },
  )

  it('把带着旧合并提交的仓库第一次推到空的远端：通过', async () => {
    const repository = await TemporaryRepository.create({ tools: [] })
    await repository.prepareGit('init', '-q', '--bare', '-b', 'main', 'node_modules/remote.git')
    await repository.prepareGit('remote', 'add', 'origin', './node_modules/remote.git')
    await repository.prepareGit('switch', '-q', '-c', 'old')
    await repository.addCommit('old')
    await repository.prepareGit('switch', '-q', 'main')
    await repository.addCommit('base')
    await repository.prepareGit('merge', '-q', 'old', '-m', '旧的合并提交')
    const result = await repository.git('push', '-q', 'origin', 'main')
    expect(result.status, result.output).toBe(0)
  })

  it('只推标签：不检查', async () => {
    const repository = await repositoryWithRemote()
    await advanceMain(repository)
    await repository.prepareGit('merge', '-q', 'main', '-m', '合并主分支')
    await repository.prepareGit('tag', 'v1')
    const result = await repository.git('push', '-q', 'origin', 'v1')
    expect(result.status, result.output).toBe(0)
  })

  it('使用方用 exclude_tags 关闭：通过', async () => {
    const repository = await repositoryWithRemote(
      `${DEFAULT_CONFIG}pre-push:\n  exclude_tags: [linear-history]\n`,
    )
    await advanceMain(repository)
    await repository.prepareGit('merge', '-q', 'main', '-m', '合并主分支')
    const result = await repository.git('push', '-q', 'origin', 'feat')
    expect(result.status, result.output).toBe(0)
  })
})

describe('lockfile', () => {
  /** 启用 lockfile 规则（默认配置为了速度关掉了它），并提交一份与 package.json 一致的 pnpm-lock.yaml */
  async function lockfileRepository(): Promise<TemporaryRepository> {
    const repository = await TemporaryRepository.create({
      config: 'extends:\n  - node_modules/@ruleo/lefthook-config/lefthook.yml\n',
    })
    await repository.run('pnpm', ['install', '--lockfile-only'])
    await repository.stage('pnpm-lock.yaml')
    await repository.commit('chore: lockfile', NO_HOOKS)
    return repository
  }

  it('改了 package.json 但依赖没变：通过', async () => {
    const repository = await lockfileRepository()
    await repository.write(
      'package.json',
      `${JSON.stringify({ description: '只改描述', name: 'consumer' }, undefined, 2)}\n`,
    )
    await repository.stage('package.json')
    const result = await repository.commit('chore: 更新描述')
    expect(result.status, result.output).toBe(0)
  })

  /** 加一个本地依赖（link: 不用联网），pnpm install 更新磁盘上的 lockfile，只暂存 package.json */
  async function addLocalDependency(repository: TemporaryRepository): Promise<void> {
    await repository.write('local/package.json', '{ "name": "local" }\n')
    await repository.write(
      'package.json',
      `${JSON.stringify({ dependencies: { local: 'link:./local' }, name: 'consumer' }, undefined, 2)}\n`,
    )
    await repository.run('pnpm', ['install', '--lockfile-only'])
    await repository.stage('package.json', 'local/package.json')
  }

  it('更新了 lockfile 但没有 git add：拦下，第一行是说明', async () => {
    const repository = await lockfileRepository()
    await addLocalDependency(repository)
    const result = await repository.commit('chore: 加依赖')
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toMatch(failedJob('lockfile'))
    expect(firstLine(result), result.raw).toBe(
      'pnpm-lock.yaml 有未暂存的改动，提交进去的是旧版本：git add pnpm-lock.yaml 后再提交',
    )
  })

  it('lockfile 和 package.json 一起暂存：通过', async () => {
    const repository = await lockfileRepository()
    await addLocalDependency(repository)
    await repository.stage('pnpm-lock.yaml')
    const result = await repository.commit('chore: 加依赖')
    expect(result.status, result.output).toBe(0)
    expect(await repository.committed('pnpm-lock.yaml')).toContain('link:local')
  })

  it('加了依赖但没更新 lockfile：拦下', async () => {
    const repository = await lockfileRepository()
    await repository.write(
      'package.json',
      `${JSON.stringify({ dependencies: { 'left-pad': '1.3.0' }, name: 'consumer' }, undefined, 2)}\n`,
    )
    await repository.stage('package.json')
    const result = await repository.commit('chore: 加依赖')
    expect(result.status).not.toBe(0)
    expect(result.output).toMatch(failedJob('lockfile'))
    expect(firstLine(result), result.raw).toBe(
      'pnpm-lock.yaml 与 package.json 不一致：运行 pnpm install 后 git add pnpm-lock.yaml',
    )
  })
})
