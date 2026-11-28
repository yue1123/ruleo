/**
 * 发布产物的端到端测试：像使用方一样用 pnpm 安装打包出来的 tarball，再在 Node 里真实运行一帧。
 *
 * 仓库里 exports 指向 src/index.ts，发布时换成 tsdown 的产物。产物缺文件、exports 写错、
 * 打包进了 Node 专用的模块（使用方在浏览器里用），在其他测试里都发现不了。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { rmSync, readdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

/** 临时的使用方项目，在 beforeAll 里创建 */
const project = { directory: '' }

/** 在使用方项目里运行的脚本：装上手动的 rAF，安排三步各一个回调，执行一帧 */
const SCRIPT = `
const queue = []
globalThis.requestAnimationFrame = (callback) => { queue.push(callback) }
const { frame, cancelFrame } = await import('@ruleo/frame')
const log = []
frame.render(() => log.push('render'))
frame.update(() => log.push('update'))
const read = frame.read(() => log.push('read'))
cancelFrame(read)
frame.read(() => log.push('read'))
for (const callback of queue.splice(0)) callback(16)
console.log(JSON.stringify(log))
`

describe('发布产物', () => {
  beforeAll(() => {
    const directory = mkdtempSync(path.join(tmpdir(), 'frame-package-'))
    project.directory = directory
    // pnpm pack 会先执行 prepack（构建），并按 publishConfig 改写 exports
    execFileSync('pnpm', ['pack', '--pack-destination', directory], {
      cwd: PKG_ROOT,
      stdio: 'pipe',
    })
    const tarball = readdirSync(directory).find((name) => name.endsWith('.tgz'))!
    writeFileSync(
      path.join(directory, 'package.json'),
      JSON.stringify({
        name: 'consumer',
        private: true,
        type: 'module',
        dependencies: { '@ruleo/frame': `file:./${tarball}` },
      }),
    )
    execFileSync('pnpm', ['install', '--prefer-offline', '--ignore-workspace'], {
      cwd: directory,
      stdio: 'pipe',
    })
    writeFileSync(path.join(directory, 'run.mjs'), SCRIPT)
  }, 180_000)

  afterAll(() => {
    rmSync(project.directory, { recursive: true, force: true })
  })

  it('安装后能执行一帧：按 read → update → render 的顺序，取消的不执行', () => {
    const output = execFileSync('node', ['run.mjs'], { cwd: project.directory, encoding: 'utf8' })
    expect(JSON.parse(output)).toEqual(['read', 'update', 'render'])
  })

  it('产物只有 ES 模块和类型声明，不引用任何其他模块', () => {
    const output = path.join(project.directory, 'node_modules/@ruleo/frame/dist')
    expect(readdirSync(output).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'index.d.ts',
      'index.js',
    ])
    // 只看语句，注释里出现的 import 字样不算
    expect(readFileSync(path.join(output, 'index.js'), 'utf8')).not.toMatch(
      /^\s*(import|export .* from)\s|\bimport\(|\brequire\(/m,
    )
  })
})
