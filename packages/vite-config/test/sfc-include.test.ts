/**
 * Vue 项目的 tsconfig include 漏了 .vue：.vue 里的路径别名在开发、测试、构建时都解析不到。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { fakeVue } from './fake-vue.ts'
import { conventions } from '../src/index.ts'
import { buildIn, serveIn, PKG_ROOT, runVitest, createProject } from './helpers.ts'

const MISSING_VUE =
  '.vue 文件里的路径别名解析不到：在 tsconfig.json 的 include 里加上 "src/**/*.vue"'

function tsconfig(include: string[]): string {
  return JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } }, include })
}

/** main.ts 引用 App.vue，App.vue 再用 @/ 引用 util.ts */
function createVueProject(files: Record<string, string | null> = {}): string {
  return createProject({
    'tsconfig.json': tsconfig(['src']),
    'src/App.vue': "export { answer } from '@/util'\n",
    'src/main.ts': "import { answer } from '@/App.vue'\n\nconsole.log(answer, __APP_METADATA__)\n",
    ...files,
  })
}

describe('include 漏了 .vue', () => {
  it('拦下：构建', async () => {
    await expect(buildIn(createVueProject(), [fakeVue(), conventions()])).rejects.toThrow(
      MISSING_VUE,
    )
  })

  it('拦下：启动开发服务器', async () => {
    await expect(serveIn(createVueProject(), [fakeVue(), conventions()])).rejects.toThrow(
      MISSING_VUE,
    )
  })

  it('拦下：运行 Vitest', () => {
    const root = createVueProject({
      'vite.config.ts': `import { defineConfig } from 'vite'
import { conventions } from '${path.join(PKG_ROOT, 'src/index.ts')}'
import { fakeVue } from '${path.join(PKG_ROOT, 'test/fake-vue.ts')}'

export default defineConfig({ plugins: [fakeVue(), conventions()] })
`,
      'src/a.test.ts': "import { it } from 'vitest'\n\nit('a', () => {})\n",
    })
    const { status, output } = runVitest(root)
    expect(status).not.toBe(0)
    expect(output).toContain(MISSING_VUE)
  })

  it('拦下：paths 写在 references 引用的 tsconfig 里，报错指向那个文件', async () => {
    const root = createVueProject({
      'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
      'tsconfig.app.json': tsconfig(['src']),
    })
    await expect(buildIn(root, [fakeVue(), conventions()])).rejects.toThrow(
      '在 tsconfig.app.json 的 include 里加上 "src/**/*.vue"',
    )
  })

  it('放行：include 写了 .vue，构建能解析 .vue 里的别名', async () => {
    const root = createVueProject({ 'tsconfig.json': tsconfig(['src', 'src/**/*.vue']) })
    await expect(buildIn(root, [fakeVue(), conventions()])).resolves.toBeUndefined()
  })

  it('放行：没有 Vue 插件时不检查', async () => {
    await expect(serveIn(createVueProject(), [conventions()])).resolves.toBeUndefined()
  })

  it('放行：别名指向的目录不存在，找不到能试的导入', async () => {
    const root = createVueProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { paths: { '@/*': ['./missing/*'] } },
        include: ['src'],
      }),
    })
    await expect(serveIn(root, [fakeVue(), conventions()])).resolves.toBeUndefined()
  })

  it('放行：从 .ts 也解析不到（paths 写在被 extends 的文件里，猜错了目录），不下结论', async () => {
    const root = createVueProject({
      'tsconfig.json': JSON.stringify({ extends: './configs/base.json', include: ['src'] }),
      'configs/base.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
    })
    await expect(serveIn(root, [fakeVue(), conventions()])).resolves.toBeUndefined()
  })

  it('放行：paths: false 时不检查', async () => {
    await expect(
      serveIn(createVueProject(), [fakeVue(), conventions({ paths: false })]),
    ).resolves.toBeUndefined()
  })
})
