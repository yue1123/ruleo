/* eslint-disable no-template-curly-in-string -- MCP 配置里的 ${变量} 是原样写进文件的占位符，不是模板字符串 */

/** MCP：每个工具的条目怎么写，以及只改 ruleo 管的条目（纯函数） */

import { it, expect, describe } from 'vitest'

import type { McpServer } from '../../src/plugins/ai/mcp.ts'

import { hashOf } from '../../src/plugins/ai/ledger.ts'
import { parseObject, UnreadableError } from '../../src/plugins/ai/jsonc.ts'
import { mergeJson, mergeToml, isEmptyMcpJson } from '../../src/plugins/ai/mcp-file.ts'
import { renderCodex, renderEntry, literalVariables } from '../../src/plugins/ai/mcp.ts'

const STDIO: McpServer = {
  name: 'docs',
  origin: 'mcp/mcp.json',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', 'docs-mcp', '${ROOT}'],
  env: { TOKEN: '${DOCS_TOKEN}' },
}
const HTTP: McpServer = {
  name: 'search',
  origin: 'mcp/mcp.json',
  transport: 'http',
  url: 'https://example.com/${PATH}',
  headers: { Authorization: 'Bearer ${KEY}' },
  timeout: 1500,
}

describe('每个工具的条目', () => {
  it('Claude Code：带 type，${变量} 原样（它自己展开）', () => {
    expect(renderEntry('claude', STDIO)).toEqual({
      type: 'stdio',
      command: 'npx',
      args: ['-y', 'docs-mcp', '${ROOT}'],
      env: { TOKEN: '${DOCS_TOKEN}' },
    })
    expect(renderEntry('claude', HTTP)).toEqual({
      type: 'http',
      url: 'https://example.com/${PATH}',
      headers: { Authorization: 'Bearer ${KEY}' },
    })
  })

  it('Cursor：stdio 不写 type，变量换成 ${env:变量}', () => {
    expect(renderEntry('cursor', STDIO)).toEqual({
      command: 'npx',
      args: ['-y', 'docs-mcp', '${env:ROOT}'],
      env: { TOKEN: '${env:DOCS_TOKEN}' },
    })
    expect(renderEntry('cursor', HTTP)).toEqual({
      type: 'http',
      url: 'https://example.com/${env:PATH}',
      headers: { Authorization: 'Bearer ${env:KEY}' },
    })
  })

  it('Copilot：stdio 叫 local，带 tools 和 timeout', () => {
    expect(renderEntry('copilot', STDIO)).toEqual({
      type: 'local',
      tools: ['*'],
      command: 'npx',
      args: ['-y', 'docs-mcp', '${ROOT}'],
      env: { TOKEN: '${DOCS_TOKEN}' },
    })
    expect(renderEntry('copilot', HTTP)).toMatchObject({ type: 'http', timeout: 1500 })
  })

  it('Antigravity：不写 type，超时叫 timeoutSeconds', () => {
    expect(renderEntry('antigravity', STDIO)).toEqual({
      command: 'npx',
      args: ['-y', 'docs-mcp', '${ROOT}'],
      env: { TOKEN: '${DOCS_TOKEN}' },
    })
    // 团队仓库里是毫秒，它要整数秒：往上取整，不会变成 0（0 是用默认值）
    expect(renderEntry('antigravity', HTTP)).toEqual({
      url: 'https://example.com/${PATH}',
      headers: { Authorization: 'Bearer ${KEY}' },
      timeoutSeconds: 2,
    })
    expect(renderEntry('antigravity', { ...STDIO, timeout: 600_000 })).toMatchObject({
      timeoutSeconds: 600,
    })
    expect(renderEntry('antigravity', { ...STDIO, timeout: 1 })).toMatchObject({
      timeoutSeconds: 1,
    })
  })

  it('Codex：TOML 的段，env 和请求头是子表', () => {
    expect(renderCodex({ ...STDIO, args: ['docs-mcp'], env: { MODE: 'ci' } })).toBe(
      '[mcp_servers.docs]\ncommand = "npx"\nargs = ["docs-mcp"]\n\n[mcp_servers.docs.env]\nMODE = "ci"',
    )
    expect(renderCodex({ ...HTTP, url: 'https://example.com', headers: { 'X-Team': 'web' } })).toBe(
      '[mcp_servers.search]\nurl = "https://example.com"\nstartup_timeout_sec = 2\n\n[mcp_servers.search.http_headers]\nX-Team = "web"',
    )
  })

  it('Codex：它不展开 ${变量}，换成按变量名取值的字段', () => {
    expect(renderCodex({ ...STDIO, args: [], env: { TOKEN: '${TOKEN}', MODE: 'ci' } })).toBe(
      '[mcp_servers.docs]\ncommand = "npx"\nargs = []\nenv_vars = ["TOKEN"]\n\n[mcp_servers.docs.env]\nMODE = "ci"',
    )
    const headers = { Authorization: 'Bearer ${KEY}', 'X-Key': '${OTHER}', 'X-Team': 'web' }
    expect(renderCodex({ ...HTTP, url: 'https://example.com', headers })).toBe(
      [
        '[mcp_servers.search]',
        'url = "https://example.com"',
        'bearer_token_env_var = "KEY"',
        'startup_timeout_sec = 2',
        '',
        '[mcp_servers.search.http_headers]',
        'X-Team = "web"',
        '',
        '[mcp_servers.search.env_http_headers]',
        'X-Key = "OTHER"',
      ].join('\n'),
    )
  })

  it('Codex：没有对应写法的变量原样写，列出在哪里', () => {
    expect(renderCodex(STDIO)).toContain('TOKEN = "${DOCS_TOKEN}"')
    expect(literalVariables(STDIO)).toEqual(['args', 'env.TOKEN'])
    expect(literalVariables({ ...HTTP, headers: { 'X-Key': 'v1 ${KEY}' } })).toEqual([
      'url',
      'headers.X-Key',
    ])
    expect(literalVariables({ ...HTTP, url: 'https://example.com' })).toEqual([])
  })
})

const entry = renderEntry('claude', STDIO)
const recorded = hashOf(JSON.stringify(entry))

describe('JSON 配置：只改 ruleo 管的条目', () => {
  it('文件不存在：新建', () => {
    const merged = mergeJson(undefined, {
      desired: new Map([['docs', entry]]),
      ledger: {},
      isForced: false,
    })
    expect(JSON.parse(merged.text ?? '')).toEqual({ mcpServers: { docs: entry } })
    expect(merged.changes).toEqual([{ name: 'docs', action: 'add' }])
    expect(merged.ledger).toEqual({ docs: recorded })
  })

  it('别的键、别的条目和注释都留着；已经一样时原文不变', () => {
    const head =
      '{\n  // 我的设置\n  "theme": "dark",\n  "mcpServers": {\n    "mine": {\n      "command": "a"\n    }'
    const text = `${head}\n  }\n}\n`
    const added = mergeJson(text, {
      desired: new Map([['docs', entry]]),
      ledger: {},
      isForced: false,
    })
    expect(added.text?.startsWith(head)).toBe(true)
    expect(JSON.parse((added.text ?? '').replace('// 我的设置', ''))).toEqual({
      theme: 'dark',
      mcpServers: { mine: { command: 'a' }, docs: entry },
    })
    const again = mergeJson(added.text, {
      desired: new Map([['docs', entry]]),
      ledger: added.ledger,
      isForced: false,
    })
    expect(again.text).toBe(added.text)
    expect(again.changes).toEqual([{ name: 'docs', action: 'current' }])
  })

  it('同名的条目不是 ruleo 写的：跳过，--force 才覆盖', () => {
    const text = '{ "mcpServers": { "docs": { "command": "mine" } } }\n'
    const skipped = mergeJson(text, {
      desired: new Map([['docs', entry]]),
      ledger: {},
      isForced: false,
    })
    expect(skipped.text).toBe(text)
    expect(skipped.changes).toEqual([{ name: 'docs', action: 'skip' }])
    expect(skipped.ledger).toEqual({})
    const forced = mergeJson(text, {
      desired: new Map([['docs', entry]]),
      ledger: {},
      isForced: true,
    })
    expect(JSON.parse(forced.text ?? '')).toEqual({ mcpServers: { docs: entry } })
  })

  it('你改过 ruleo 写的条目：保留，账本照旧记着', () => {
    const text = '{ "mcpServers": { "docs": { "command": "changed" } } }\n'
    const kept = mergeJson(text, {
      desired: new Map([['docs', entry]]),
      ledger: { docs: recorded },
      isForced: false,
    })
    expect(kept.text).toBe(text)
    expect(kept.changes).toEqual([{ name: 'docs', action: 'keep' }])
    expect(kept.ledger).toEqual({ docs: recorded })
  })

  it('团队删了：ruleo 写的删掉，你改过的留下并不再记', () => {
    const text = `${JSON.stringify({ mcpServers: { docs: entry, mine: { command: 'a' } } }, undefined, 2)}\n`
    const removed = mergeJson(text, {
      desired: new Map(),
      ledger: { docs: recorded },
      isForced: false,
    })
    expect(JSON.parse(removed.text ?? '')).toEqual({ mcpServers: { mine: { command: 'a' } } })
    const changed = text.replace('"npx"', '"node"')
    const kept = mergeJson(changed, {
      desired: new Map(),
      ledger: { docs: recorded },
      isForced: false,
    })
    expect(kept.text).toBe(changed)
    expect(kept.changes).toEqual([{ name: 'docs', action: 'keep' }])
    expect(kept.ledger).toEqual({})
  })

  it('同名的条目恰好一样、账本里没有：不记账，--force 才认领', () => {
    const text = `${JSON.stringify({ mcpServers: { docs: entry } }, undefined, 2)}\n`
    const desired = new Map([['docs', entry]])
    const same = mergeJson(text, { desired, ledger: {}, isForced: false })
    expect(same.changes).toEqual([{ name: 'docs', action: 'current' }])
    expect(same.ledger).toEqual({})
    expect(mergeJson(text, { desired, ledger: {}, isForced: true }).ledger).toEqual({
      docs: recorded,
    })
  })

  it('读不出来：报错，不改', () => {
    expect(() =>
      mergeJson('{ "mcpServers": ', { desired: new Map(), ledger: {}, isForced: false }),
    ).toThrow(UnreadableError)
    expect(() => mergeJson('[]', { desired: new Map(), ledger: {}, isForced: false })).toThrow(
      UnreadableError,
    )
  })

  it.each([
    ['唯一一项，后面有逗号', '{"mcpServers": {"docs": ENTRY,},}', {}],
    ['逗号前面有注释', '{"mcpServers": {"docs": ENTRY /* 我的, */ , // x\n},}', {}],
    ['还有别的项', '{"mcpServers": {"a": 1, "docs": ENTRY,},}', { a: 1 }],
    ['在前面', '{"mcpServers": {"docs": ENTRY, "a": 1,},}', { a: 1 }],
  ])('删掉以后还读得出来（允许末尾的逗号）：%s', (_name, template, left) => {
    const text = template.replace('ENTRY', () => JSON.stringify(entry))
    const input = { desired: new Map(), ledger: { docs: recorded }, isForced: false }
    const removed = mergeJson(text, input)
    expect(removed.changes).toEqual([{ name: 'docs', action: 'remove' }])
    expect(parseObject(removed.text ?? '')).toEqual({ mcpServers: left })
    const comments = /\/\*.*?\*\//u.exec(text) ?? []
    for (const comment of comments) expect(removed.text).toContain(comment)
  })

  it('ruleo 新建的文件删空了可以删掉', () => {
    expect(isEmptyMcpJson('{\n  "mcpServers": {}\n}\n')).toBe(true)
    expect(isEmptyMcpJson('{ "mcpServers": {}, "theme": "dark" }')).toBe(false)
  })
})

describe('Codex 的 config.toml', () => {
  const block = renderCodex(STDIO)
  const own =
    '# 我的设置\nmodel = "o3"\n\n[mcp_servers.mine]\ncommand = "a"\n\n[profiles.fast]\nmodel = "mini"\n'

  it('加在末尾，删掉以后文件逐字节回到原样', () => {
    const added = mergeToml(own, {
      desired: new Map([['docs', block]]),
      ledger: {},
      isForced: false,
    })
    expect(added.text).toBe(`${own}\n${block}\n`)
    const removed = mergeToml(added.text, {
      desired: new Map(),
      ledger: added.ledger,
      isForced: false,
    })
    expect(removed.text).toBe(own)
  })

  it('原地更新，连同子表；后面的段不受影响', () => {
    const middle = `model = "o3"\n\n${block}\n\n[profiles.fast]\nmodel = "mini"\n`
    const updatedServer = renderCodex({ ...STDIO, args: ['docs-mcp'], env: {} })
    const updated = mergeToml(middle, {
      desired: new Map([['docs', updatedServer]]),
      ledger: { docs: hashOf(block) },
      isForced: false,
    })
    expect(updated.text).toBe(
      `model = "o3"\n\n${updatedServer}\n\n[profiles.fast]\nmodel = "mini"\n`,
    )
    expect(updated.changes).toEqual([{ name: 'docs', action: 'update' }])
  })

  it('同名的段不是 ruleo 写的：跳过', () => {
    const text = '[mcp_servers.docs]\ncommand = "mine"\n'
    const skipped = mergeToml(text, {
      desired: new Map([['docs', block]]),
      ledger: {},
      isForced: false,
    })
    expect(skipped.text).toBe(text)
    expect(skipped.changes).toEqual([{ name: 'docs', action: 'skip' }])
  })

  it('已经一样：原文不变（CRLF 也认得出）', () => {
    const text = `${block}\n`.replaceAll('\n', '\r\n')
    const same = mergeToml(text, {
      desired: new Map([['docs', block]]),
      ledger: { docs: hashOf(block) },
      isForced: false,
    })
    expect(same.text).toBe(text)
    expect(same.changes).toEqual([{ name: 'docs', action: 'current' }])
  })

  it('只剩 ruleo 的段时，删掉以后是空文件', () => {
    const removed = mergeToml(`${block}\n`, {
      desired: new Map(),
      ledger: { docs: hashOf(block) },
      isForced: false,
    })
    expect(removed.text).toBe('')
  })

  /** 用户在 ruleo 的段后面加了自己的内容：ruleo 的段没变，更新和删除都只动它 */
  it.each([
    ['表数组', '[[hooks]]\nname = "x"\n'],
    ['注释和表', '# 快的配置\n[profiles.fast]\nmodel = "mini"\n'],
    ['表头里有引号和空格', '[ profiles . "a ] b" ]\nmodel = "mini"\n'],
  ])('后面的%s不算 ruleo 的段', (_title, tail) => {
    const text = `model = "o3"\n\n${block}\n\n${tail}`
    const ledger = { docs: hashOf(block) }
    const next = renderCodex({ ...STDIO, args: ['docs-mcp'] })
    for (const isForced of [false, true]) {
      const updated = mergeToml(text, { desired: new Map([['docs', next]]), ledger, isForced })
      expect(updated.changes).toEqual([{ name: 'docs', action: 'update' }])
      expect(updated.text).toBe(`model = "o3"\n\n${next}\n\n${tail}`)
      const removed = mergeToml(text, { desired: new Map(), ledger, isForced })
      expect(removed.text).toBe(`model = "o3"\n\n${tail}`)
    }
  })

  it('多行的值里像表头的行不算表头', () => {
    const own = [
      '[mcp_servers.docs]',
      'args = [',
      '  ["a"],',
      '  ["b"]',
      ']',
      'note = """',
      '[profiles.fast]',
      '"""',
      '',
      '[tail]',
      'x = 1',
      '',
    ].join('\n')
    const forced = mergeToml(own, {
      desired: new Map(),
      ledger: { docs: 'other' },
      isForced: true,
    })
    expect(forced.text).toBe('[tail]\nx = 1\n')
  })

  it.each([
    [
      '[mcp_servers] 下面的一行',
      '[mcp_servers]\ndocs = { command = "mine" }\nother = { command = "b" }\n',
    ],
    ['[mcp_servers] 下面带点的键', '[mcp_servers]\ndocs.command = "mine"\nother.command = "b"\n'],
    ['顶层带点的键', 'mcp_servers.docs.command = "mine"\nmcp_servers.other.command = "b"\n'],
    [
      '带引号的表头',
      '[mcp_servers."docs"]\ncommand = "mine"\n\n[mcp_servers.other]\ncommand = "b"\n',
    ],
  ])('同名的服务写成%s：认得出来，跳过；--force 换掉，别的留着', (_title, text) => {
    const desired = new Map([['docs', block]])
    const skipped = mergeToml(text, { desired, ledger: {}, isForced: false })
    expect(skipped.changes).toEqual([{ name: 'docs', action: 'skip' }])
    expect(skipped.text).toBe(text)
    const forced = mergeToml(text, { desired, ledger: {}, isForced: true })
    expect(forced.text).not.toContain('mine')
    expect(forced.text).toContain('"b"')
    expect(forced.text).toContain(block)
    const again = mergeToml(forced.text, { desired, ledger: forced.ledger, isForced: false })
    expect(again.changes).toEqual([{ name: 'docs', action: 'current' }])
  })

  it('同一个服务分在两处：两处都算它的，--force 合成一段', () => {
    const text = `[mcp_servers.docs]\ncommand = "a"\n\n[tail]\nx = 1\n\n[mcp_servers.docs.env]\nA = "1"\n`
    const desired = new Map([['docs', block]])
    const forced = mergeToml(text, { desired, ledger: {}, isForced: true })
    expect(forced.text).toBe(`${block}\n\n[tail]\nx = 1\n`)
  })

  it.each([
    ['括号', 'args = ["a"'],
    ['多行字符串', 'note = """没有收尾'],
  ])('%s没有收尾：分不清后面的行属于谁，强制也不改', (_kind, line) => {
    expect(() =>
      mergeToml(`model = "o4"\n${line}\n\n[mcp_servers.docs]\ncommand = "mine"\n`, {
        desired: new Map([['docs', block]]),
        ledger: {},
        isForced: true,
      }),
    ).toThrow('第 2 行')
  })

  it('mcp_servers 整个写成一行：加不进别的服务，报错，不改', () => {
    expect(() =>
      mergeToml('mcp_servers = { mine = { command = "a" } }\n', {
        desired: new Map([['docs', block]]),
        ledger: {},
        isForced: false,
      }),
    ).toThrow(UnreadableError)
  })
})
