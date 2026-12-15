/* eslint-disable no-template-curly-in-string -- MCP 配置里的 ${变量} 是原样写进文件的占位符，不是模板字符串 */

/** MCP：每个工具的条目怎么写，以及只改 ruleo 管的条目（纯函数） */

import { it, expect, describe } from 'vitest'

import type { McpServer } from '../../src/plugins/ai/mcp.ts'

import {
  hashOf,
  mergeJson,
  mergeToml,
  renderCodex,
  renderEntry,
  McpParseError,
  isEmptyMcpJson,
} from '../../src/plugins/ai/mcp.ts'

const STDIO: McpServer = {
  name: 'docs',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', 'docs-mcp', '${ROOT}'],
  env: { TOKEN: '${DOCS_TOKEN}' },
}
const HTTP: McpServer = {
  name: 'search',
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

  it('Antigravity：和 Claude Code 一样，只是不写 type', () => {
    expect(renderEntry('antigravity', STDIO)).not.toHaveProperty('type')
  })

  it('Codex：TOML 的段，env 和请求头是子表', () => {
    expect(renderCodex(STDIO)).toBe(
      '[mcp_servers.docs]\ncommand = "npx"\nargs = ["-y", "docs-mcp", "${ROOT}"]\n\n[mcp_servers.docs.env]\nTOKEN = "${DOCS_TOKEN}"',
    )
    expect(renderCodex(HTTP)).toBe(
      '[mcp_servers.search]\nurl = "https://example.com/${PATH}"\nstartup_timeout_sec = 2\n\n[mcp_servers.search.http_headers]\nAuthorization = "Bearer ${KEY}"',
    )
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

  it('读不出来：报错，不改', () => {
    expect(() =>
      mergeJson('{ "mcpServers": ', { desired: new Map(), ledger: {}, isForced: false }),
    ).toThrow(McpParseError)
    expect(() => mergeJson('[]', { desired: new Map(), ledger: {}, isForced: false })).toThrow(
      McpParseError,
    )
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
})
