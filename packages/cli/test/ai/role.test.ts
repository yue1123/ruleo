/** 按角色分发：公共的给所有人，roles/<角色>/ 里的只给选了它的人 */

import { it, expect, describe, beforeEach } from 'vitest'

import {
  ai,
  read,
  write,
  aiJson,
  connect,
  hasFile,
  install,
  useHome,
  changeTeam,
  exitCodeOf,
  errorCodeOf,
  teamRepository,
  workspaceProject,
} from './helpers.ts'

const home = useHome()

function reviewSkill(body: string) {
  return `---\nname: review\ndescription: 审查\n---\n\n${body}\n`
}
function servers(...names: string[]) {
  return JSON.stringify({ servers: names.map((name) => ({ name, command: `run-${name}` })) })
}

const FILES = {
  'rules/common.md': '公共\n',
  'rules/style.md': '公共的风格\n',
  'mcp/mcp.json': servers('docs'),
  'roles/frontend/rules/vue.md': '前端\n',
  'roles/frontend/rules/style.md': '前端的风格\n',
  'roles/frontend/skills/review/SKILL.md': reviewSkill('前端的'),
  'roles/frontend/mcp/mcp.json': servers('figma'),
  'roles/backend/rules/sql.md': '后端\n',
  'roles/backend/rules/style.md': '后端的风格\n',
  'roles/backend/skills/review/SKILL.md': reviewSkill('后端的'),
}

beforeEach(() => {
  install(home.current, ['claude'])
})

async function scopeOf(cwd: string, ...parameters: string[]) {
  const { item } = await aiJson(cwd, ...parameters)
  return item?.data?.scopes[0]
}

describe.each(['workspace', 'user'] as const)('role（%s）', (scope) => {
  it('选了角色多给角色的；换角色后，没改过的删掉，改过的保留', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES), scope })
    const base = scope === 'user' ? home.current : cwd
    const rule = (name: string) => `.claude/rules/${name}.md`
    expect(read(base, rule('style'))).toBe('公共的风格\n')
    expect(hasFile(base, rule('vue'))).toBe(false)

    const chosen = await ai(cwd, 'role', 'frontend')
    expect(chosen.exitCode).toBe(0)
    expect(chosen.stdout).toContain('角色 frontend')
    expect(hasFile(base, rule('vue'))).toBe(false)
    await ai(cwd, 'pull')
    expect(read(base, rule('vue'))).toBe('前端\n')
    expect(read(base, rule('style'))).toBe('前端的风格\n')
    expect(read(base, rule('common'))).toBe('公共\n')
    expect(read(base, '.claude/skills/review/SKILL.md')).toContain('前端的')
    expect(await exitCodeOf(cwd, 'status')).toBe(0)

    write(base, rule('vue'), '我改的\n')
    await ai(cwd, 'role', 'backend')
    const pull = await aiJson(cwd, 'pull')
    expect(read(base, rule('vue'))).toBe('我改的\n')
    expect(pull.item?.issues?.map((issue) => issue.file)).toEqual([
      scope === 'user' ? `~/${rule('vue')}` : rule('vue'),
    ])
    expect(read(base, rule('style'))).toBe('后端的风格\n')
    expect(read(base, rule('sql'))).toBe('后端\n')

    await ai(cwd, 'role', '--clear')
    await ai(cwd, 'pull')
    expect(hasFile(base, rule('sql'))).toBe(false)
    expect(hasFile(base, '.claude/skills/review/SKILL.md')).toBe(false)
    expect(read(base, rule('style'))).toBe('公共的风格\n')
    await ai(cwd, 'uninstall')
    expect(hasFile(base, rule('style'))).toBe(false)
  })
})

describe('role', () => {
  it('没有 roles/ 的团队仓库：什么都不多，也不提角色', async () => {
    const { cwd } = await connect()
    const { stdout, stderr } = await ai(cwd, 'status')
    expect(stdout + stderr).not.toContain('角色')
    const scope = await scopeOf(cwd, 'status')
    expect(scope).toMatchObject({ roles: [], availableRoles: [], shadowed: [] })
  })

  it('有角色但没选：只给公共的，提示有哪些', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const { stdout } = await ai(cwd, 'status')
    expect(stdout).toContain('角色 没选（有 backend、frontend，运行 pnpm ruleo ai role <角色> 选）')
    const list = await ai(cwd, 'role')
    expect(list.exitCode).toBe(0)
    expect(list.stdout).toContain('backend、frontend')
    expect(await scopeOf(cwd, 'role')).toMatchObject({
      roles: [],
      availableRoles: ['backend', 'frontend'],
    })
  })

  it('选过以后再看：选了哪些、还有哪些；全选了就不提，status 里也只写选了的', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    await ai(cwd, 'role', 'frontend')
    const list = await ai(cwd, 'role')
    expect(list.exitCode).toBe(0)
    expect(list.stdout).toMatch(/^ {2}角色 frontend（还可以选 backend）$/mu)
    const status = await ai(cwd, 'status')
    expect(status.stdout).toMatch(/^ {2}角色 frontend$/mu)

    await ai(cwd, 'role', 'frontend', 'backend')
    const all = await ai(cwd, 'role')
    expect(all.stdout).toMatch(/^ {2}角色 frontend、backend$/mu)
  })

  it('同名的：先选的角色优先，其次后选的，最后公共的；告诉跳过了哪一份', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    await ai(cwd, 'role', 'backend', 'frontend')
    const scope = await scopeOf(cwd, 'pull')
    expect(read(cwd, '.claude/rules/style.md')).toBe('后端的风格\n')
    expect(read(cwd, '.claude/skills/review/SKILL.md')).toContain('后端的')
    const servers = JSON.parse(read(cwd, '.mcp.json')) as { mcpServers: object }
    expect(Object.keys(servers.mcpServers)).toEqual(['docs', 'figma'])
    expect(scope?.shadowed).toEqual([
      { skipped: 'roles/frontend/rules/style.md', used: 'roles/backend/rules/style.md' },
      { skipped: 'rules/style.md', used: 'roles/backend/rules/style.md' },
      { skipped: 'roles/frontend/skills/review', used: 'roles/backend/skills/review' },
    ])
    const { stdout } = await ai(cwd, 'status')
    expect(stdout).toContain('同名、没有用 rules/style.md（用的是 roles/backend/rules/style.md）')

    await ai(cwd, 'role', 'frontend', 'backend')
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/rules/style.md')).toBe('前端的风格\n')
  })

  it('MCP 的同名服务也一样，跳过的写明是哪个', async () => {
    const team = teamRepository({
      'mcp/mcp.json': servers('docs', 'figma'),
      'roles/frontend/mcp/mcp.json': JSON.stringify({
        servers: [{ name: 'figma', command: 'mine' }],
      }),
    })
    const { cwd } = await connect({ team })
    await ai(cwd, 'role', 'frontend')
    const scope = await scopeOf(cwd, 'pull')
    expect(read(cwd, '.mcp.json')).toContain('"mine"')
    expect(scope?.shadowed).toEqual([
      { skipped: 'mcp/mcp.json 的 figma', used: 'roles/frontend/mcp/mcp.json 的 figma' },
    ])
  })

  it('只差大小写的也算同名：有的文件系统上是同一个文件', async () => {
    const team = teamRepository({ 'rules/Style.md': 'A\n', 'roles/web/rules/style.md': 'B\n' })
    const { cwd } = await connect({ team })
    await ai(cwd, 'role', 'web')
    const scope = await scopeOf(cwd, 'pull')
    expect(scope?.shadowed).toEqual([
      { skipped: 'rules/Style.md', used: 'roles/web/rules/style.md' },
    ])
    expect(read(cwd, '.claude/rules/style.md')).toBe('B\n')
    expect(await exitCodeOf(cwd, 'status')).toBe(0)
  })

  it('只改了文件名的大小写、你改过内容：保留你的', async () => {
    const team = teamRepository({ 'rules/Style.md': 'A\n', 'roles/web/rules/style.md': 'B\n' })
    const { cwd } = await connect({ team })
    write(cwd, '.claude/rules/Style.md', '我的\n')
    await ai(cwd, 'role', 'web')
    await ai(cwd, 'pull')
    // 分大小写的文件系统上是两个文件，我的那份也留着
    expect(read(cwd, '.claude/rules/Style.md')).toBe('我的\n')
  })

  it('没有这个角色：报错，列出有哪些，不改', async () => {
    const { cwd } = await connect({ team: teamRepository(FILES) })
    const { error } = await aiJson(cwd, 'role', 'design')
    expect(error?.code).toBe('AI_ROLE_NOT_FOUND')
    expect(error?.message).toContain('backend、frontend')
    expect(await scopeOf(cwd, 'role')).toMatchObject({ roles: [] })
    expect(await errorCodeOf(cwd, 'role', 'backend', '--clear')).toBe('AI_ROLE_CONFLICT')
  })

  it('选的角色后来被团队删了：警告，按没有它处理', async () => {
    const team = teamRepository(FILES)
    const { cwd } = await connect({ team })
    await ai(cwd, 'role', 'backend')
    await ai(cwd, 'pull')
    changeTeam(team, {
      'roles/backend/rules/sql.md': undefined,
      'roles/backend/rules/style.md': undefined,
      'roles/backend/skills/review/SKILL.md': undefined,
    })
    const { stderr } = await ai(cwd, 'pull')
    expect(stderr).toContain('没有角色 backend')
    expect(hasFile(cwd, '.claude/rules/sql.md')).toBe(false)
    expect(read(cwd, '.claude/rules/style.md')).toBe('公共的风格\n')
  })

  it('init --role：接入时就选好；写错了不接入', async () => {
    const cwd = workspaceProject()
    const team = teamRepository(FILES)
    expect(await errorCodeOf(cwd, 'init', team, '--role', 'design')).toBe('AI_ROLE_NOT_FOUND')
    expect(await errorCodeOf(cwd, 'status')).toBe('AI_NOT_INITIALIZED')
    await ai(cwd, 'init', team, '--role', 'frontend')
    await ai(cwd, 'pull')
    expect(read(cwd, '.claude/rules/vue.md')).toBe('前端\n')
  })

  it('没选的角色里写错了也报：路径写明在哪个角色下', async () => {
    const cwd = workspaceProject()
    const team = teamRepository({ 'rules/a.md': 'a\n', 'roles/web/mcp/mcp.json': '{' })
    const { error } = await aiJson(cwd, 'init', team)
    expect(error?.code).toBe('AI_TEAM_INVALID')
    expect(error?.message).toContain('roles/web/mcp/mcp.json：不是合法的 JSON')
  })
})
