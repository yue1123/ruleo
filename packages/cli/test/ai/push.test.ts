/** 推回团队：还原成团队的写法，和最新的合并后推一个新分支；含密钥、没同意、没有权限时都不推 */

import path from 'node:path'
import { chmodSync } from 'node:fs'
import { it, expect, describe, beforeEach } from 'vitest'

import { git, project } from '../helpers.ts'
import { compareStrings } from '../../src/index.ts'
import { requestUrl } from '../../src/plugins/ai/git-push.ts'
import {
  ai,
  read,
  write,
  aiJson,
  connect,
  hasFile,
  install,
  useHome,
  snapshot,
  changeTeam,
  STYLE_RULE,
  errorCodeOf,
  aiInTerminal,
  teamRepository,
} from './helpers.ts'

const home = useHome()

beforeEach(() => {
  install(home.current)
  write(home.current, '.gitconfig', '[user]\n  name = Me\n  email = me@example.com\n')
})

const CURSOR_STYLE = '.cursor/rules/style.mdc'

/** 团队仓库里推上来的分支 */
function branches(team: string) {
  return git(team, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/ruleo')
    .split('\n')
    .filter((name) => name !== '')
}

function pushed(team: string, file: string) {
  return git(team, 'show', `${branches(team)[0] ?? ''}:${file}`)
}

function edit(cwd: string, file: string, from: string, to: string) {
  write(cwd, file, read(cwd, file).split(from).join(to))
}

describe.each(['workspace', 'user'] as const)('推回（%s）', (scope) => {
  it('从 Cursor 里改的规则还原成团队的写法，推成新分支；默认分支和本地都不动', async () => {
    const { cwd, team } = await connect({ scope })
    const base = scope === 'user' ? home.current : cwd
    const main = git(team, 'rev-parse', 'main')
    edit(base, CURSOR_STYLE, 'es-toolkit', 'es-toolkit，不用 lodash')
    const before = snapshot(base)
    const { exitCode, stdout } = await ai(cwd, 'push', '--yes')
    expect(exitCode).toBe(0)
    expect(stdout).toMatch(/分支 ruleo\/\d{8}-[\da-f]{8}/u)
    expect(branches(team)).toHaveLength(1)
    expect(pushed(team, 'rules/style.md')).toBe(
      STYLE_RULE.replace('es-toolkit', 'es-toolkit，不用 lodash'),
    )
    expect(git(team, 'rev-parse', 'main')).toBe(main)
    expect(snapshot(base)).toEqual(before)

    // 合并以后 pull：不再算你改过的，别的工具也换成新的
    git(team, 'merge', '--quiet', branches(team)[0] ?? '')
    const { item } = await aiJson(cwd, 'pull')
    expect(item?.issues).toEqual([])
    expect(read(base, '.claude/rules/style.md')).toContain('不用 lodash')
  })
})

describe('推哪些', () => {
  it('不写文件名：改过的规则和 skill；新建的不推，写出来才推', async () => {
    const { cwd, team } = await connect()
    write(cwd, '.claude/rules/mine.md', '我自己的\n')
    write(cwd, '.claude/skills/review/SKILL.md', '---\nname: review\ndescription: 评审\n---\n\nx\n')
    write(cwd, '.claude/skills/review/run.sh', 'echo\n')
    chmodSync(path.join(cwd, '.claude/skills/review/run.sh'), 0o755)
    edit(cwd, '.claude/skills/deploy/scripts/run.sh', 'deploy', 'deploy v2')
    const { item } = await aiJson(cwd, 'push', '--yes')
    expect(item?.data?.push?.files).toEqual([
      {
        path: '.claude/skills/deploy/scripts/run.sh',
        origin: 'skills/deploy/scripts/run.sh',
        action: 'update',
      },
    ])
    const named = await aiJson(
      cwd,
      'push',
      '--yes',
      '.claude/rules/mine.md',
      '.claude/skills/review',
    )
    expect(
      named.item?.data?.push?.files.map(({ origin, action }) => `${action} ${origin}`),
    ).toEqual(['add rules/mine.md', 'add skills/review/SKILL.md', 'add skills/review/run.sh'])
    const branch = item?.data?.push?.branch ?? ''
    const other = named.item?.data?.push?.branch ?? ''
    expect(git(team, 'ls-tree', '-r', other, 'skills/review/run.sh')).toContain('100755')
    expect(git(team, 'diff', '--name-only', 'main', branch)).toBe('skills/deploy/scripts/run.sh\n')
  })

  it('没有改过：不建分支', async () => {
    const { cwd, team } = await connect()
    const { exitCode, stdout } = await ai(cwd, 'push', '--yes')
    expect(exitCode).toBe(0)
    expect(stdout).toContain('没有要推的')
    expect(branches(team)).toEqual([])
  })

  it('同一条规则在几个工具里改得一样只推一份；不一样要写明推哪一份', async () => {
    const { cwd, team } = await connect()
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    edit(cwd, '.claude/rules/style.md', 'es-toolkit', '甲')
    const same = await aiJson(cwd, 'push', '--dry-run')
    expect(same.item?.data?.push?.files).toHaveLength(1)
    edit(cwd, '.claude/rules/style.md', '甲', '乙')
    const { exitCode, item } = await aiJson(cwd, 'push', '--yes')
    expect(exitCode).toBe(1)
    expect(item?.issues?.[0]?.message).toContain('写明推哪一份')
    expect(branches(team)).toEqual([])
    await ai(cwd, 'push', '--yes', CURSOR_STYLE)
    expect(pushed(team, 'rules/style.md')).toContain('甲。')
  })

  it('AGENTS.md 的规则区域、MCP 推不回去：说明到哪里改', async () => {
    const { cwd, team } = await connect()
    edit(cwd, 'AGENTS.md', 'Conventional Commits', '随便写')
    edit(cwd, '.cursor/mcp.json', 'docs-mcp', 'other-mcp')
    const { item } = await aiJson(cwd, 'push', '--yes')
    expect(item?.issues?.map(({ file = '' }) => file).toSorted(compareStrings)).toEqual([
      '.cursor/mcp.json',
      'AGENTS.md',
    ])
    expect(item?.issues?.[0]?.message).toContain('到团队仓库的 rules/、mcp/mcp.json、hooks/ 里改')
    const named = await aiJson(cwd, 'push', '--yes', 'AGENTS.md')
    expect(named.exitCode).toBe(1)
    expect(branches(team)).toEqual([])
  })

  it('不在工具目录里的、不存在的、没改过的', async () => {
    const { cwd } = await connect()
    const other = await aiJson(cwd, 'push', '--yes', 'package.json')
    expect(other.item?.issues?.[0]?.message).toContain('先放进工具的规则目录')
    expect(await errorCodeOf(cwd, 'push', '--yes', 'nope.md')).toBe('AI_PUSH_FILE_NOT_FOUND')
    // 空的文件名解析出来是当前目录：不能把项目里新建的规则和 skill 都算进要推的
    expect(await errorCodeOf(cwd, 'push', '--yes', '')).toBe('AI_EMPTY_OPTION')
    const same = await aiJson(cwd, 'push', '--yes', CURSOR_STYLE)
    expect(same.item?.issues?.[0]?.message).toContain('没有改过')
  })

  it('推过、还没合并：不再建分支；又改了才推；分支删了可以重推', async () => {
    const { cwd, team } = await connect()
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    await ai(cwd, 'push', '--yes')
    const again = await ai(cwd, 'push', '--yes')
    expect(again.exitCode).toBe(0)
    expect(again.stdout).toContain('等它合并')
    expect(branches(team)).toHaveLength(1)
    edit(cwd, CURSOR_STYLE, '甲', '甲乙')
    await ai(cwd, 'push', '--yes')
    expect(branches(team)).toHaveLength(2)
    for (const branch of branches(team)) git(team, 'branch', '--delete', '--force', branch)
    await ai(cwd, 'push', '--yes')
    expect(branches(team)).toHaveLength(1)
  })
})

describe('和团队的新提交合并', () => {
  const LONG = Array.from({ length: 9 }, (_, index) => `第 ${String(index + 1)} 条。`).join('\n\n')

  it('改的不是同一处：合在一起，团队的改动不丢；中间 pull 过几次也一样', async () => {
    const team = teamRepository({ 'rules/long.md': `${LONG}\n` })
    const { cwd } = await connect({ team })
    edit(cwd, '.cursor/rules/long.mdc', '第 1 条', '我改的第 1 条')
    changeTeam(team, { 'rules/long.md': `${LONG.replace('第 9 条', '团队改的第 9 条')}\n` })
    await ai(cwd, 'pull')
    changeTeam(team, { 'rules/other.md': 'x\n' })
    await ai(cwd, 'pull')
    const { exitCode } = await ai(cwd, 'push', '--yes')
    expect(exitCode).toBe(0)
    const merged = pushed(team, 'rules/long.md')
    expect(merged).toContain('我改的第 1 条')
    expect(merged).toContain('团队改的第 9 条')
    expect(hasFile(home.current, '.ruleo/ai/projects')).toBe(true)
  })

  it('改了同一处、团队删掉了、新建的重名：列出来不推', async () => {
    const { cwd, team } = await connect()
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    edit(cwd, '.cursor/rules/commit.mdc', 'Conventional Commits', 'B')
    write(cwd, '.claude/rules/fresh.md', '我的\n')
    changeTeam(team, {
      'rules/style.md': STYLE_RULE.replace('es-toolkit', 'C'),
      'rules/commit.md': undefined,
      'rules/fresh.md': '团队的\n',
    })
    const { exitCode, item } = await aiJson(
      cwd,
      'push',
      '--yes',
      CURSOR_STYLE,
      '.cursor/rules/commit.mdc',
      '.claude/rules/fresh.md',
    )
    expect(exitCode).toBe(1)
    const messages = item?.issues?.map(({ message }) => message) ?? []
    expect(messages).toEqual([
      expect.stringContaining('同一处，合不上'),
      expect.stringContaining('团队已经删掉或挪走了'),
      expect.stringContaining('团队仓库里已经有 rules/fresh.md'),
    ])
    expect(branches(team)).toEqual([])
  })

  it('团队已经有一样的改动：不推', async () => {
    const { cwd, team } = await connect()
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    changeTeam(team, { 'rules/style.md': STYLE_RULE.replace('es-toolkit', '甲') })
    const { stdout } = await ai(cwd, 'push', '--yes')
    expect(stdout).toContain('团队已经有了')
    expect(branches(team)).toEqual([])
  })

  it('固定在 tag：合并到默认分支最新的内容上；固定在分支：合并到那个分支', async () => {
    const { cwd, team } = await connect()
    git(team, 'tag', 'v1')
    git(team, 'branch', 'next')
    await ai(cwd, 'pin', 'v1')
    await ai(cwd, 'pull')
    changeTeam(team, { 'rules/new.md': 'x\n' })
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    const onTag = await aiJson(cwd, 'push', '--yes')
    expect(onTag.item?.data?.push?.target).toBe('main')
    expect(pushed(team, 'rules/new.md')).toBe('x\n')
    const shown = await ai(cwd, 'push', '--dry-run')
    expect(shown.stdout).toContain('你固定在 v1')
    await ai(cwd, 'pin', 'next')
    edit(cwd, CURSOR_STYLE, '甲', '甲乙')
    const onBranch = await aiJson(cwd, 'push', '--yes')
    expect(onBranch.item?.data?.push?.target).toBe('next')
  })

  it('角色里的规则推回角色的目录', async () => {
    const team = teamRepository({ 'roles/web/rules/css.md': '用 Tailwind。\n' })
    const { cwd } = await connect({ team })
    await ai(cwd, 'role', 'web')
    await ai(cwd, 'pull')
    edit(cwd, '.claude/rules/css.md', 'Tailwind', 'Tailwind v4')
    await ai(cwd, 'push', '--yes')
    expect(pushed(team, 'roles/web/rules/css.md')).toBe('用 Tailwind v4。\n')
  })
})

describe('推之前', () => {
  it('含密钥：拒绝，报出文件和行号，不打印内容', async () => {
    const { cwd, team } = await connect()
    const token = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_')
    write(cwd, CURSOR_STYLE, `${read(cwd, CURSOR_STYLE)}\ntoken: ${token}\n`)
    const line =
      read(cwd, CURSOR_STYLE)
        .split('\n')
        .findIndex((text) => text.includes(token)) + 1
    for (const flag of ['--yes', '--dry-run']) {
      const { error } = await aiJson(cwd, 'push', flag)
      expect(error?.code).toBe('AI_PUSH_SECRET')
      expect(error?.message).toContain(`${CURSOR_STYLE}:${String(line)}  GitHub token`)
      expect(error?.message).not.toContain(token)
    }
    write(cwd, CURSOR_STYLE, read(cwd, CURSOR_STYLE).replace(token, '去 1Password 里拿'))
    expect(await errorCodeOf(cwd, 'push', '--yes', '--message', token)).toBe('AI_PUSH_SECRET')
    expect(branches(team)).toEqual([])
  })

  it('--dry-run 列出差别，什么都不推、不改', async () => {
    const { cwd, team } = await connect()
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    const before = snapshot(cwd)
    const { exitCode, stdout } = await ai(cwd, 'push', '--dry-run')
    expect(exitCode).toBe(0)
    expect(stdout).toContain('更新 rules/style.md（.cursor/rules/style.mdc）')
    expect(stdout).toContain('+工具函数用 甲。')
    expect(branches(team)).toEqual([])
    expect(snapshot(cwd)).toEqual(before)
    expect(await errorCodeOf(cwd, 'status')).toBeUndefined()
  })

  it('没有终端又没写 --yes：报错里列出内容，不推', async () => {
    const { cwd, team } = await connect()
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    const { error } = await aiJson(cwd, 'push')
    expect(error?.code).toBe('AI_PUSH_CONFIRM_REQUIRED')
    expect(error?.message).toContain('+工具函数用 甲。')
    expect(branches(team)).toEqual([])
  })

  it('终端里：默认不推，按 y 才推', async () => {
    const { cwd, team } = await connect()
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    const refused = await aiInTerminal(cwd, { until: 'esc 取消', keys: ['\r'] }, 'push')
    expect(refused.stdout).toContain('没有推')
    expect(refused.stderr).toContain('+工具函数用 甲。')
    expect(branches(team)).toEqual([])
    const accepted = await aiInTerminal(cwd, { until: 'esc 取消', keys: ['y', '\r'] }, 'push')
    expect(accepted.stdout).toContain('推好了')
    expect(branches(team)).toHaveLength(1)
  })

  it('推上去团队仓库会读不出来：拦下', async () => {
    const { cwd, team } = await connect()
    edit(cwd, '.claude/skills/deploy/SKILL.md', 'description: 部署到预览环境\n', '')
    const { error } = await aiJson(cwd, 'push', '--yes')
    expect(error?.code).toBe('AI_PUSH_INVALID')
    expect(error?.message).toContain('skills/deploy/SKILL.md：在 frontmatter 里写上 description')
    expect(branches(team)).toEqual([])
  })
})

describe('推不上去', () => {
  it('没有写权限：报 AI_PUSH_DENIED，本地不变，再推一次不会以为推过了', async () => {
    const source = teamRepository()
    const bare = path.join(project({}), 'team.git')
    git(source, 'clone', '--quiet', '--bare', source, bare)
    write(bare, 'hooks/pre-receive', '#!/bin/sh\necho "permission denied" >&2\nexit 1\n')
    chmodSync(path.join(bare, 'hooks/pre-receive'), 0o755)
    const { cwd } = await connect({ team: bare })
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    const before = snapshot(cwd)
    expect(await errorCodeOf(cwd, 'push', '--yes')).toBe('AI_PUSH_DENIED')
    expect(await errorCodeOf(cwd, 'push', '--yes')).toBe('AI_PUSH_DENIED')
    expect(snapshot(cwd)).toEqual(before)
    chmodSync(path.join(bare, 'hooks/pre-receive'), 0o644)
    await ai(cwd, 'push', '--yes', '--message', 'docs: 换一个写法')
    expect(branches(bare)).toHaveLength(1)
    expect(git(bare, 'log', '-1', '--format=%s %an', branches(bare)[0] ?? '')).toBe(
      'docs: 换一个写法 Me\n',
    )
  })

  it('连不上：报错，什么都不做', async () => {
    const bare = path.join(project({}), 'team.git')
    const source = teamRepository()
    git(source, 'clone', '--quiet', '--bare', source, bare)
    const { cwd } = await connect({ team: bare })
    edit(cwd, CURSOR_STYLE, 'es-toolkit', '甲')
    chmodSync(bare, 0o000)
    const code = await errorCodeOf(cwd, 'push', '--yes')
    chmodSync(bare, 0o755)
    expect(code).toBe('AI_FETCH_FAILED')
  })
})

describe('建合并请求的链接', () => {
  // 带密码的地址拼起来写：这个文件自己不能被提交前的密钥检查拦下
  it.each([
    ['git@github.com:acme/ai.git', 'https://github.com/acme/ai/compare/main...ruleo%2Fa?expand=1'],
    [
      ['https://me', 't0ken@github.com/acme/ai'].join(':'),
      'https://github.com/acme/ai/compare/main...ruleo%2Fa?expand=1',
    ],
    [
      'ssh://git@gitlab.acme.com:2222/web/ai.git',
      'https://gitlab.acme.com/web/ai/-/merge_requests/new?merge_request%5Bsource_branch%5D=ruleo%2Fa&merge_request%5Btarget_branch%5D=main',
    ],
    [
      'https://bitbucket.org/acme/ai.git',
      'https://bitbucket.org/acme/ai/pull-requests/new?source=ruleo%2Fa&dest=main',
    ],
    ['https://git.acme.com/web/ai.git', undefined],
    ['/Users/me/team', undefined],
  ])('%s', (repository, url) => {
    expect(requestUrl(repository, { base: 'main', branch: 'ruleo/a' })).toBe(url)
  })
})
