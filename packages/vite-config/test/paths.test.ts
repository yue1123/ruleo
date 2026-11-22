import { it, expect, describe } from 'vitest'

import { conventions } from '../src/index.ts'
import { buildIn, resolveIn, createProject } from './helpers.ts'

const CONFLICT =
  'resolve.alias 中的 @ 与 tsconfig 的 paths["@/*"] 重复：删掉 vite.config.ts 里的这条 alias'

describe('paths', () => {
  it('放行：只在 tsconfig 写 paths，构建能解析 @/ 导入', async () => {
    await expect(buildIn(createProject(), conventions())).resolves.toBeUndefined()
  })

  it('拦下：alias 与 paths 重复（字符串）', async () => {
    const root = createProject()
    await expect(
      resolveIn(root, conventions(), 'build', { resolve: { alias: { '@': `${root}/src` } } }),
    ).rejects.toThrow(CONFLICT)
  })

  it('拦下：alias 与 paths 重复（正则）', async () => {
    const root = createProject()
    await expect(
      resolveIn(root, conventions(), 'serve', {
        resolve: { alias: [{ find: /^@\//, replacement: `${root}/src/` }] },
      }),
    ).rejects.toThrow(String.raw`resolve.alias 中的 /^@\// 与 tsconfig 的 paths["@/*"] 重复`)
  })

  it('拦下：paths 写在 references 引用的 tsconfig 里（create-vue 的结构）', async () => {
    const root = createProject({
      'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
      'tsconfig.app.json': JSON.stringify({
        compilerOptions: { paths: { '@/*': ['./src/*'] } },
        include: ['src'],
      }),
    })
    await expect(
      resolveIn(root, conventions(), 'build', { resolve: { alias: { '@': `${root}/src` } } }),
    ).rejects.toThrow(CONFLICT)
  })

  it('拦下：references 指向目录时，读该目录下的 tsconfig.json', async () => {
    const root = createProject({
      'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './app' }] }),
      'app/tsconfig.json': JSON.stringify({
        compilerOptions: { paths: { '@/*': ['../src/*'] } },
        include: ['../src'],
      }),
    })
    await expect(
      resolveIn(root, conventions(), 'build', { resolve: { alias: { '@': `${root}/src` } } }),
    ).rejects.toThrow(CONFLICT)
  })

  it('拦下：比 paths 更具体的 alias（字符串）', async () => {
    const root = createProject()
    await expect(
      resolveIn(root, conventions(), 'build', {
        resolve: { alias: { '@/components': `${root}/src/ui` } },
      }),
    ).rejects.toThrow('resolve.alias 中的 @/components 与 tsconfig 的 paths["@/*"] 重复')
  })

  it('拦下：比 paths 更具体的 alias（正则）', async () => {
    const root = createProject()
    await expect(
      resolveIn(root, conventions(), 'build', {
        resolve: { alias: [{ find: /^@\/components\//, replacement: `${root}/src/ui/` }] },
      }),
    ).rejects.toThrow(
      String.raw`resolve.alias 中的 /^@\/components\// 与 tsconfig 的 paths["@/*"] 重复`,
    )
  })

  it('放行：tsconfig 有兜底的 "*" 键时，无关的 alias 不算重复', async () => {
    const root = createProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { paths: { '@/*': ['./src/*'], '*': ['./types/*'] } },
      }),
    })
    await expect(
      resolveIn(root, conventions(), 'build', {
        resolve: { alias: [{ find: /^lodash$/, replacement: 'lodash-es' }] },
      }),
    ).resolves.toBeDefined()
  })

  it('放行：与 paths 无关的 alias', async () => {
    const root = createProject()
    await expect(
      resolveIn(root, conventions(), 'build', {
        resolve: { alias: { lodash: 'lodash-es', '@x': `${root}/x` } },
      }),
    ).resolves.toBeDefined()
  })

  it('放行：paths: false 时不打开 tsconfigPaths，也不检查', async () => {
    const root = createProject()
    const config = await resolveIn(root, conventions({ paths: false }), 'build', {
      resolve: { alias: { '@': `${root}/src` } },
    })
    expect(config.resolve.tsconfigPaths).toBe(false)
  })
})
