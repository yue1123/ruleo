/**
 * unreachableHint：哪些失败算「连不上」（给出检查网络、连 VPN 的提示），哪些不算。
 * 原文照 git（curl、ssh）、pnpm / npm 和 Node 实际的输出写
 */

import { it, expect, describe } from 'vitest'

import { unreachableHint } from '../src/index.ts'

const HINT = '检查网络，需要连 VPN 才能访问的先连上，再重试：'

describe('连不上：提示检查网络和 VPN，说出连不上的 host', () => {
  it.each([
    [
      'git https：域名解析不了',
      "fatal: unable to access 'https://gitlab.corp.example/team/ai.git/': Could not resolve host: gitlab.corp.example",
      'gitlab.corp.example',
    ],
    [
      'git ssh：域名解析不了',
      'ssh: Could not resolve hostname gitlab.corp.example: nodename nor servname provided, or not known\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.',
      'gitlab.corp.example',
    ],
    [
      'git ssh：连接超时',
      'ssh: connect to host gitlab.corp.example port 22: Operation timed out\nfatal: Could not read from remote repository.',
      'gitlab.corp.example',
    ],
    [
      'git https：连不上端口',
      "fatal: unable to access 'http://127.0.0.1:9/x.git/': Failed to connect to 127.0.0.1 port 9 after 0 ms: Couldn't connect to server",
      '127.0.0.1',
    ],
    [
      'git https：连接超时',
      "fatal: unable to access 'https://gitlab.corp.example/x.git/': Connection timed out after 300001 milliseconds",
      'gitlab.corp.example',
    ],
    [
      'git：网络不可达',
      'ssh: connect to host 10.0.0.8 port 22: Network is unreachable',
      '10.0.0.8',
    ],
    [
      'git https：前面有代理，握手时断了（git 的界面是中文）',
      "致命错误：无法访问 'https://gitlab.corp.example/team/ai.git/'：LibreSSL SSL_connect: SSL_ERROR_SYSCALL in connection to gitlab.corp.example:443",
      'gitlab.corp.example',
    ],
    [
      'npm：域名解析不了',
      'npm error code ENOTFOUND\nnpm error network request to https://npm.corp.example/@ruleo%2fcli failed, reason: getaddrinfo ENOTFOUND npm.corp.example',
      'npm.corp.example',
    ],
    [
      'pnpm：连接被拒',
      'ERR_PNPM_META_FETCH_FAIL  GET https://npm.corp.example/@ruleo%2Fcli: request to https://npm.corp.example/@ruleo%2Fcli failed, reason: connect ECONNREFUSED 10.0.0.9:443',
      'npm.corp.example',
    ],
    [
      'npm：断开（VPN 掉了）',
      'npm error code ECONNRESET\nnpm error network request to https://npm.corp.example/@ruleo%2fcli failed, reason: socket hang up',
      'npm.corp.example',
    ],
  ])('%s', (_name, detail, host) => {
    expect(unreachableHint(detail)).toBe(`${HINT}连不上 ${host}。`)
  })

  it('原文里没有 host：用调用方说的目标，再没有就只说网络连不上', () => {
    expect(unreachableHint('Error: getaddrinfo EAI_AGAIN', { target: '团队仓库' })).toBe(
      `${HINT}连不上团队仓库。`,
    )
    expect(unreachableHint('read ETIMEDOUT')).toBe(`${HINT}网络连不上。`)
  })

  it('等太久被结束了：原文里什么都没有也算', () => {
    expect(
      unreachableHint('Command failed: pnpm view @ruleo/cli dist-tags.latest', {
        isTimedOut: true,
        target: '包的源',
      }),
    ).toBe(`${HINT}连不上包的源，等了太久没有结果。`)
  })

  it('地址里的用户名、密码不会带出来', () => {
    const secret = ['s3', 'cr3t'].join('')
    const hint = unreachableHint(
      `fatal: unable to access 'https://bob:${secret}@gitlab.corp.example/x.git/': Connection refused`,
    )
    expect(hint).toBe(`${HINT}连不上 gitlab.corp.example。`)
  })
})

describe('别的失败：不提示，检查网络没有用', () => {
  it.each([
    [
      'https 鉴权失败',
      "remote: HTTP Basic: Access denied\nfatal: Authentication failed for 'https://gitlab.corp.example/x.git/'",
    ],
    [
      'ssh 鉴权失败',
      'git@gitlab.corp.example: Permission denied (publickey).\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.',
    ],
    [
      '仓库不存在',
      "remote: Repository not found.\nfatal: repository 'https://github.com/x/y.git/' not found",
    ],
    ['本地路径不对', "fatal: '/nonexistent/templates' does not appear to be a git repository"],
    ['没有这个分支', "fatal: couldn't find remote ref main"],
    [
      '证书不对',
      "fatal: unable to access 'https://gitlab.corp.example/x.git/': SSL certificate problem: self-signed certificate in certificate chain",
    ],
    [
      '源里没有这个包',
      'npm error code E404\nnpm error 404 Not Found - GET https://registry.npmjs.org/@ruleo%2fcli - Not found',
    ],
    [
      'pnpm：没有权限',
      'ERR_PNPM_FETCH_401  GET https://npm.corp.example/@ruleo%2Fcli: Unauthorized - 401',
    ],
    ['返回的不是版本号', '返回的不是版本号：undefined'],
  ])('%s', (_name, detail) => {
    expect(unreachableHint(detail, { target: '团队仓库' })).toBeUndefined()
  })
})
