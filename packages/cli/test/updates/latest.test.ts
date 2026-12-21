/** queryLatest 失败时的报错：连不上（超时、原文说连不上）先说检查网络和 VPN，别的照旧让人检查源 */

import { it, expect, describe } from 'vitest'

import type { Io } from '../../src/core/io.ts'
import type { LatestQuery } from '../../src/core/updates/install.ts'

import { failureOf } from '../helpers.ts'
import { queryLatest } from '../../src/core/updates/latest.ts'

const io = { env: process.env, signal: new AbortController().signal } as unknown as Io

/** 用 Node 跑一段脚本代替包管理器 */
function fake(script: string): LatestQuery {
  return { command: process.execPath, parameters: ['-e', script], read: (stdout) => stdout.trim() }
}

async function messageOf(query: LatestQuery, timeLimit?: number): Promise<string> {
  const error = await failureOf(queryLatest([query], process.cwd(), io, timeLimit))
  expect(error).toBeInstanceOf(Error)
  return (error as Error).message
}

describe('查不到最新版本', () => {
  it('等太久被结束：说检查网络和 VPN', async () => {
    const message = await messageOf(fake('setTimeout(() => {}, 10_000)'), 200)
    expect(message.split('\n', 2)).toEqual([
      '检查网络，需要连 VPN 才能访问的先连上，再重试：连不上包的源（.npmrc 里的 registry），等了太久没有结果。',
      expect.stringMatching(/^查不到最新版本，问的是 /u),
    ])
  })

  it('原文说连不上：说出 host', async () => {
    const script =
      "console.error('npm error network request to https://npm.corp.example/x failed, reason: getaddrinfo ENOTFOUND npm.corp.example'); process.exit(1)"
    const message = await messageOf(fake(script))
    expect(message.split('\n', 1)[0]).toBe(
      '检查网络，需要连 VPN 才能访问的先连上，再重试：连不上 npm.corp.example。',
    )
  })

  it('源里没有这个包：照旧让人检查源，不提 VPN', async () => {
    const script =
      "console.error('npm error 404 Not Found - GET https://registry.npmjs.org/@ruleo%2fcli'); process.exit(1)"
    const message = await messageOf(fake(script))
    expect(message).toMatch(/^运行 \S+ -e .* 看看网络和源对不对：查不到最新版本。\n/u)
    expect(message).not.toContain('VPN')
  })
})
