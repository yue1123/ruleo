/** 升级有冲突以后：提交不了、怎么交给 AI、处理完再继续。真实的模板仓库和项目 */

import path from 'node:path'
import { rmSync, readFileSync } from 'node:fs'
import { it, expect, describe, beforeEach } from 'vitest'

import type { Copy } from '../../src/index.ts'
import type { CreateOptions } from '../../src/plugins/create/index.ts'

import { KEYS, inFakeTerminal } from '../terminal.ts'
import { runCli, runCommand } from '../../src/testing.ts'
import { create } from '../../src/plugins/create/index.ts'
import { BASIC_REPO, emptyDirectory, templateRepository } from './helpers.ts'
import { git, dataOf, runBin, useHome, commitAll, write as writeFile } from '../helpers.ts'

useHome()

const SENTENCE = '处理模板升级的冲突，先运行 pnpm ruleo upgrade-template --conflicts'

const project = { source: '', directory: '' }

/** 建好项目，两边各改同一行，再改 package.json 的同一个脚本；模板另外新加一个文件 */
beforeEach(async () => {
  const source = templateRepository({ ...BASIC_REPO, 'layers/base/a.md': '头\n原来\n尾\n' }, true)
  const cwd = emptyDirectory()
  const argv = ['create', 'app', '-t', 'app', '--source', source, '--ref', 'main']
  const { exitCode, stderr } = await runCli(argv, { cwd })
  expect(exitCode, stderr).toBe(0)
  const directory = path.join(cwd, 'app')
  const manifest = read(directory, 'package.json').replace('"vite"', '"vite --port 1"')
  writeFile(directory, 'package.json', manifest)
  writeFile(directory, 'a.md', '头\n项目\n尾\n')
  commitAll(directory)
  writeFile(source, 'layers/base/a.md', '头\n模板\n尾\n')
  writeFile(source, 'layers/base/new.txt', 'new\n')
  writeFile(
    source,
    'templates/app/package.json',
    JSON.stringify({ scripts: { dev: 'vite --host' }, dependencies: { vue: '^3.5.0' } }),
  )
  commitAll(source)
  Object.assign(project, { source, directory })
})

function read(directory: string, file: string): string {
  return readFileSync(path.join(directory, file), 'utf8')
}

function upgrade(...argv: string[]) {
  return runCli(['upgrade-template', ...argv], { cwd: project.directory })
}

/** 起进程：同一个进程里 ruleo.config.ts 只加载一次，读到的还是升级前的提交 */
const upgradeAgain = (...argv: string[]) => runBin(project.directory, ['upgrade-template', ...argv])

describe('升级有冲突', () => {
  it('登记成 git 的合并冲突，提交不了；处理完 git add 以后能提交，再升级就是最新', async () => {
    const { directory } = project
    const { exitCode } = await upgrade()
    expect(exitCode).toBe(1)
    expect(git(directory, 'status', '--porcelain')).toBe(
      'UU a.md\nUU package.json\n M ruleo.config.ts\n?? new.txt\n',
    )
    expect(() => git(directory, 'commit', '-m', 'x')).toThrow()

    writeFile(directory, 'a.md', '头\n合好了\n尾\n')
    git(directory, 'add', '--all')
    git(directory, 'commit', '-m', 'x')
    expect(upgradeAgain()).toMatchObject({ status: 0 })
  })

  it('不是人在终端里运行：接着给出两边各是什么、怎么处理', async () => {
    const { stdout } = await upgrade()
    expect(stdout).toContain(`  a.md  两边改了同一处，文件里写着冲突标记，处理完要删掉
    <<<<<<< 项目
    项目
    ||||||| 原来的模板
    原来
    =======
    模板
    >>>>>>> 新的模板
`)
    expect(stdout).toContain(
      '    scripts.dev：留着项目的 "vite --port 1"，模板改成了 "vite --host"\n      原来的模板是 "vite"\n',
    )
    expect(stdout).toContain('不要自己提交')
    expect(stdout).not.toContain(SENTENCE)
  })

  it('照着给出的命令撤回，和升级之前一样', async () => {
    const { directory } = project
    const { stdout } = await upgrade()
    expect(stdout).toContain('    git reset --hard\n    git clean -f -- new.txt\n')
    git(directory, 'reset', '--hard')
    git(directory, 'clean', '-f', '--', 'new.txt')
    expect(git(directory, 'status', '--porcelain')).toBe('')
  })

  it('没处理完又升级：说清楚是哪几个文件，不改文件', async () => {
    await upgrade()
    const before = git(project.directory, 'status', '--porcelain')
    const { exitCode, stdout } = await upgrade('--json')
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout)).toMatchObject({ error: { code: 'CREATE_UNRESOLVED' } })
    expect(stdout).toContain('a.md、package.json 还没处理')
    expect(git(project.directory, 'status', '--porcelain')).toBe(before)
  })
})

describe('--conflicts', () => {
  it('处理好一个少一个，都处理完退出码 0；不需要能连上模板仓库', async () => {
    const { source, directory } = project
    await upgrade()
    rmSync(source, { recursive: true })
    const all = await upgrade('--conflicts', '--json')
    expect(all.exitCode).toBe(1)
    expect(dataOf(all.stdout)).toMatchObject({
      files: [
        { path: 'a.md', kind: 'text' },
        { path: 'package.json', kind: 'package.json' },
      ],
    })
    git(directory, 'add', 'a.md')
    const rest = await upgrade('--conflicts')
    expect(rest.stdout).toContain('还有 1 个文件冲突没处理完')
    expect(rest.stdout).not.toContain('a.md')
    git(directory, 'add', 'package.json')
    expect(await upgrade('--conflicts')).toMatchObject({ exitCode: 0 })
  })

  it('正在进行 git merge：不当成升级留下的', async () => {
    const { directory } = project
    git(directory, 'checkout', '--quiet', '-b', 'topic')
    writeFile(directory, 'a.md', '分支\n')
    commitAll(directory)
    git(directory, 'checkout', '--quiet', 'main')
    writeFile(directory, 'a.md', '主干\n')
    commitAll(directory)
    expect(() => git(directory, 'merge', 'topic')).toThrow()
    const { exitCode, stdout } = await upgrade('--conflicts', '--json')
    expect(exitCode).toBe(2)
    expect(stdout).toContain('不是升级模板留下的')
  })
})

describe('人在终端里运行', () => {
  /** 回答「要不要复制」，返回画面、结果和剪贴板里的内容 */
  async function answer(keys: string[]) {
    const { directory, source } = project
    const copied: string[] = []
    const copy: Copy = (text) => {
      copied.push(text)
      return Promise.resolve('command')
    }
    const commit = git(source, 'rev-parse', 'HEAD~1').trim()
    const template = { name: 'app', source, ref: 'main', commit }
    const plugin = create({ copy } satisfies CreateOptions)
    const { screen, result } = await inFakeTerminal(
      (terminal) =>
        runCommand(plugin, 'upgrade-template', {
          cwd: directory,
          config: { template },
          mode: { interactive: true },
          terminal,
        }),
      [{ until: '复制到剪贴板', keys }],
    )
    return { screen, text: result.text, copied }
  }

  it('回车就把一句话放进剪贴板，输出里也有', async () => {
    const { screen, text, copied } = await answer([KEYS.enter])
    expect(screen).toContain('有 2 个文件冲突')
    expect(copied).toEqual([SENTENCE])
    expect(text).toContain(`把这句话发给它（已经复制到剪贴板）\n    ${SENTENCE}\n`)
    expect(text).not.toContain('<<<<<<<')
  })

  it('取消：不碰剪贴板，升级照样做完了', async () => {
    const { text, copied } = await answer([KEYS.escape])
    expect(copied).toEqual([])
    expect(text).toContain(`把这句话发给它\n    ${SENTENCE}\n`)
    expect(read(project.directory, 'new.txt')).toBe('new\n')
  })
})
