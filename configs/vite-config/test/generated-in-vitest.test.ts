/**
 * 跑测试时不改写要提交的生成文件：和现在会生成的内容一致时放行，不一致时测试直接失败。
 * 在临时项目里先构建一次生成文件，再真实运行 vitest。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { rmSync, readFileSync, writeFileSync } from 'node:fs'

import { fakeVue } from './fake-vue.ts'
import { conventions } from '../src/index.ts'
import { buildIn, PKG_ROOT, runVitest, createProject } from './helpers.ts'

const PAGE = 'export default {}\n'
const ROUTE_MAP = 'src/route-map.d.ts'
const ENVIRONMENT = 'src/environment.d.ts'

function createApp(): string {
  return createProject({
    'tsconfig.json': JSON.stringify({ include: ['src', 'src/**/*.vue'] }),
    'vite.config.ts': `import { defineConfig } from 'vite'
import { conventions } from '${path.join(PKG_ROOT, 'src/index.ts')}'
import { fakeVue } from '${path.join(PKG_ROOT, 'test/fake-vue.ts')}'

export default defineConfig({
  plugins: [fakeVue(), conventions({ testing: false, fileRoutes: true })],
})
`,
    '.env': 'VITE_FLAG=false\n',
    'src/assets/i18n/zh/banner.png': '',
    'src/main.ts': "import { routes } from 'vue-router/auto-routes'\n\nconsole.log(routes)\n",
    'src/pages/index.vue': PAGE,
    'src/a.test.ts': "import { it } from 'vitest'\n\nit('a', () => {})\n",
  })
}

async function createBuiltApp(): Promise<string> {
  const root = createApp()
  await buildIn(root, [fakeVue(), conventions({ testing: false, fileRoutes: { root } })])
  return root
}

function read(root: string, file: string): string {
  return readFileSync(path.join(root, file), 'utf8')
}

describe('跑测试时的生成文件', () => {
  it('放行：和构建生成的一致，换行符是 CRLF 也算一致', async () => {
    const root = await createBuiltApp()
    for (const file of [ROUTE_MAP, ENVIRONMENT])
      writeFileSync(path.join(root, file), read(root, file).replaceAll('\n', '\r\n'))
    const { status, output } = runVitest(root)
    expect(output).toContain('1 passed')
    expect(status).toBe(0)
  })

  it.each([
    [ROUTE_MAP, 'src/pages/about.vue', PAGE],
    [ENVIRONMENT, '.env', 'VITE_FLAG=false\nVITE_NEW=1\n'],
    ['src/i18n-images.css', 'src/assets/i18n/zh/logo.png', ''],
  ])('拦下：%s 过期了，报错写明怎么改，文件不动', async (generated, changed, content) => {
    const root = await createBuiltApp()
    const before = read(root, generated)
    writeFileSync(path.join(root, changed), content)
    const { status, output } = runVitest(root)
    expect(output).toContain(
      `生成的文件 ${generated} 不存在或者过期了：运行 pnpm build 重新生成，和这次改动一起提交`,
    )
    expect(status).not.toBe(0)
    expect(read(root, generated)).toBe(before)
  })

  it('拦下：没有提交 route-map.d.ts', async () => {
    const root = await createBuiltApp()
    rmSync(path.join(root, ROUTE_MAP))
    const { status, output } = runVitest(root)
    expect(output).toContain(`生成的文件 ${ROUTE_MAP} 不存在或者过期了`)
    expect(status).not.toBe(0)
  })

  it('放行：fileRoutes 的 dts 写成 false 时没有文件要检查', async () => {
    const root = await createBuiltApp()
    rmSync(path.join(root, ROUTE_MAP))
    const config = path.join(root, 'vite.config.ts')
    writeFileSync(config, read(root, 'vite.config.ts').replace('true })', '{ dts: false } })'))
    expect(runVitest(root).status).toBe(0)
  })
})
