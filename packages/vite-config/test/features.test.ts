/**
 * 每个功能真实构建一次：默认 / 关闭 / 自定义选项。
 */

import path from 'node:path'
import { createServer } from 'vite'
import { it, expect, describe } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import { conventions } from '../src/index.ts'
import { buildIn, resolveIn, createProject } from './helpers.ts'

function readJs(root: string): string {
  const directory = path.join(root, 'dist/assets')
  return readdirSync(directory)
    .filter((file) => file.endsWith('.js'))
    .map((file) => readFileSync(path.join(directory, file), 'utf8'))
    .join('\n')
}

describe('metadata', () => {
  it('默认：产物里有版本号和构建时间', async () => {
    const root = createProject()
    await buildIn(root, conventions())
    expect(readJs(root)).toMatch(/"version":\s*"1\.2\.3",\s*"buildTime":\s*"\d{4}-/)
  })

  it('关闭：不注入，引用 __APP_METADATA__ 的代码原样保留', async () => {
    const root = createProject()
    await buildIn(root, conventions({ metadata: false }))
    expect(readJs(root)).toContain('__APP_METADATA__')
  })

  it('root 是子目录时，版本号取上层最近的 package.json', async () => {
    const root = createProject({
      'src/index.html':
        '<!doctype html><html><body><script type="module" src="./main.ts"></script></body></html>\n',
      'src/main.ts': 'console.log(__APP_METADATA__)\n',
    })
    await buildIn(path.join(root, 'src'), conventions({ paths: false }))
    expect(readJs(path.join(root, 'src'))).toMatch(/"version":\s*"1\.2\.3"/)
  })

  it('package.json 写坏了或没写 version 时，版本号是 0.0.0', async () => {
    for (const packageJson of ['{ broken', JSON.stringify({ name: 'app', type: 'module' })]) {
      const root = createProject({ 'package.json': packageJson })
      const config = await resolveIn(root, conventions())
      expect(config.define?.__APP_METADATA__).toMatch(/"version":"0\.0\.0"/)
    }
  })
})

describe('env', () => {
  const environmentFiles = {
    '.env': '# 是否开启新功能\nVITE_FLAG=true\nVITE_COUNT=3\nVITE_VERSION=1.10\n',
    '.env.production': '# 接口配置\n# 按环境区分\nVITE_API={"base":"/api","retry":[1,2]}\n',
    '.env.local': 'VITE_SECRET=1\n',
    'src/main.ts':
      'console.log(import.meta.env.VITE_FLAG, import.meta.env.VITE_COUNT, import.meta.env.VITE_VERSION)\n',
  }

  it('默认：构建时把值解析成布尔值和数字，转回字符串会变的值保持字符串', async () => {
    const root = createProject(environmentFiles)
    await buildIn(root, conventions())
    expect(readJs(root)).toContain('console.log(true, 3, "1.10")')
  })

  it('默认：dev 时也解析成布尔值和数字', async () => {
    const root = createProject(environmentFiles)
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: conventions(),
      server: { ws: false },
    })
    try {
      const result = await server.transformRequest('/src/main.ts')
      expect(result?.code).toMatch(/"VITE_FLAG":\s*true/)
      expect(result?.code).toMatch(/"VITE_COUNT":\s*3/)
    } finally {
      await server.close()
    }
  })

  it('默认：生成 src/environment.d.ts，读所有要提交的 .env*，不读 *.local', async () => {
    const root = createProject(environmentFiles)
    await resolveIn(root, conventions(), 'build')
    expect(readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')).toBe(
      [
        '// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新',
        '',
        '// prettier-ignore',
        'interface ImportMetaEnv {',
        '  /**',
        '   * 接口配置',
        '   * 按环境区分',
        '   */',
        '  readonly VITE_API: {',
        '    readonly base: string',
        '    readonly retry: readonly number[]',
        '  }',
        '  readonly VITE_COUNT: number',
        '  /** 是否开启新功能 */',
        '  readonly VITE_FLAG: boolean',
        '  readonly VITE_VERSION: string',
        '}',
        '',
      ].join('\n'),
    )
  })

  it('同一个变量在不同 .env 文件里类型不同时，生成联合类型', async () => {
    const root = createProject({ '.env': 'VITE_X=1\n', '.env.staging': 'VITE_X=abc\n' })
    await resolveIn(root, conventions(), 'serve')
    expect(readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')).toContain(
      'readonly VITE_X: number | string',
    )
  })

  it('嵌套对象、混合数组和不同文件里的不同类型生成联合类型', async () => {
    const root = createProject({
      '.env': 'VITE_MIX=[1,"a",{"x-y":null}]\nVITE_ITEMS=[{"a":1}]\n',
      '.env.staging': 'VITE_ITEMS={"a":1}\n',
    })
    await resolveIn(root, conventions(), 'serve')
    const dts = readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')
    expect(dts).toContain(
      ['  readonly VITE_ITEMS: readonly {', '    readonly a: number', '  }[] | {'].join('\n'),
    )
    expect(dts).toContain(
      [
        '  readonly VITE_MIX: readonly (number | string | {',
        '    readonly "x-y": null',
        '  })[]',
      ].join('\n'),
    )
  })

  it('不对值求值：不是合法 JSON 的值保持字符串', async () => {
    const root = createProject({
      '.env': 'VITE_CODE={ a: 1 }\n',
      'src/main.ts': 'console.log(import.meta.env.VITE_CODE)\n',
    })
    await buildIn(root, conventions())
    expect(readJs(root)).toContain('console.log("{ a: 1 }")')
  })

  it('自定义：dts 改写生成位置，目录不存在时自动创建', async () => {
    const root = createProject(environmentFiles)
    await resolveIn(
      root,
      conventions({ env: { dts: 'types/generated/environment.d.ts' } }),
      'build',
    )
    expect(existsSync(path.join(root, 'types/generated/environment.d.ts'))).toBe(true)
    expect(existsSync(path.join(root, 'src/environment.d.ts'))).toBe(false)
  })

  it('自定义：dts: false 不生成类型文件，值照样解析', async () => {
    const root = createProject(environmentFiles)
    await buildIn(root, conventions({ env: { dts: false } }))
    expect(existsSync(path.join(root, 'src/environment.d.ts'))).toBe(false)
    expect(readJs(root)).toContain('console.log(true, 3, "1.10")')
  })

  it('用户自己 define 的 import.meta.env.X 优先', async () => {
    const root = createProject(environmentFiles)
    await buildIn(root, conventions(), { define: { 'import.meta.env.VITE_FLAG': '"custom"' } })
    expect(readJs(root)).toContain('console.log("custom", 3, "1.10")')
  })

  it('拦下：类型文件写不进去时报错', async () => {
    const root = createProject({ ...environmentFiles, blocked: 'not a directory' })
    await expect(
      resolveIn(root, conventions({ env: { dts: 'blocked/environment.d.ts' } }), 'build'),
    ).rejects.toThrow('无法写入环境变量的类型文件')
  })

  it('envDir: false 时不读 .env：不补 define，也不生成类型文件', async () => {
    const root = createProject(environmentFiles)
    const config = await resolveIn(root, conventions(), 'build', { envDir: false })
    expect(config.define?.['import.meta.env.VITE_FLAG']).toBeUndefined()
    expect(existsSync(path.join(root, 'src/environment.d.ts'))).toBe(false)
  })

  it('关闭：值保持字符串，不生成类型文件', async () => {
    const root = createProject(environmentFiles)
    await buildIn(root, conventions({ env: false }))
    expect(readJs(root)).toContain('console.log("true", "3", "1.10")')
    expect(existsSync(path.join(root, 'src/environment.d.ts'))).toBe(false)
  })
})

describe('legacy', () => {
  it('开启：dev 时 import.meta.env.LEGACY 是 false（插件自己的 apply 不被改写）', async () => {
    const config = await resolveIn(createProject(), conventions({ legacy: true }), 'serve')
    expect(config.define?.['import.meta.env.LEGACY']).toBe(false)
  })

  it('开启：产出 legacy 产物和 polyfill', async () => {
    const root = createProject()
    await buildIn(root, conventions({ legacy: true }))
    const files = readdirSync(path.join(root, 'dist/assets'))
    expect(files.some((file) => file.includes('-legacy'))).toBe(true)
    expect(files.some((file) => file.startsWith('polyfills-legacy'))).toBe(true)
  })

  it('自定义：选项传给插件（renderLegacyChunks: false 时不产出 legacy 产物）', async () => {
    const root = createProject()
    await buildIn(root, conventions({ legacy: { renderLegacyChunks: false } }))
    const files = readdirSync(path.join(root, 'dist/assets'))
    expect(files.some((file) => file.includes('-legacy'))).toBe(false)
  })
})

describe('compression', () => {
  it('开启：产出 .gz 和 .br', async () => {
    const root = createProject()
    await buildIn(root, conventions({ compression: { threshold: 0 } }))
    const files = readdirSync(path.join(root, 'dist/assets'))
    expect(files.some((file) => file.endsWith('.js.gz'))).toBe(true)
    expect(files.some((file) => file.endsWith('.js.br'))).toBe(true)
  })

  it('默认关闭', async () => {
    const root = createProject()
    await buildIn(root, conventions())
    expect(readdirSync(path.join(root, 'dist/assets')).some((file) => file.endsWith('.gz'))).toBe(
      false,
    )
  })
})

describe('analyze', () => {
  it('开启：报告写到 node_modules/.cache/analyze/', async () => {
    const root = createProject()
    await buildIn(root, conventions({ analyze: true }))
    expect(existsSync(path.join(root, 'node_modules/.cache/analyze/stats.html'))).toBe(true)
  })
})
