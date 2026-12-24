/**
 * 每个功能真实构建一次：默认 / 关闭 / 自定义选项。
 */

import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { vi, it, expect, describe } from 'vitest'
import { rmSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

import { conventions } from '../src/index.ts'
import { replaceEnvironmentDefines } from '../src/features/environment/vitest.ts'
import {
  buildIn,
  PKG_ROOT,
  resolveIn,
  runVitest,
  createProject,
  createServerIn,
} from './helpers.ts'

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
    const server = await createServerIn(root, conventions())
    try {
      const result = await server.transformRequest('/src/main.ts')
      expect(result?.code).toMatch(/"VITE_FLAG":\s*true/)
      expect(result?.code).toMatch(/"VITE_COUNT":\s*3/)
    } finally {
      await server.close()
    }
  })

  it('默认：Vitest 里 import.meta.env.X 也是解析后的值，和构建结果一致', async () => {
    const root = createProject({
      '.env': 'VITE_FLAG=false\nVITE_COUNT=3\nVITE_API={"base":"/api"}\nVITE_NAME=app\n',
      'vite.config.ts': [
        "import { defineConfig } from 'vite'",
        `import { conventions } from '${path.join(PKG_ROOT, 'src/index.ts')}'`,
        '',
        // 只测环境变量：不用 testing 的默认值，免得还要准备 setup 文件
        'export default defineConfig({ plugins: [conventions({ testing: false })] })',
        '',
      ].join('\n'),
      'src/environment.test.ts': [
        "import { it, expect } from 'vitest'",
        '',
        "it('解析后的值', () => {",
        '  expect(import.meta.env.VITE_FLAG).toBe(false)',
        '  expect(import.meta.env?.VITE_COUNT).toBe(3)',
        "  expect(import.meta.env.VITE_API).toEqual({ base: '/api' })",
        "  expect(import.meta.env.VITE_API.base).toBe('/api')",
        "  expect(import.meta.env.VITE_NAME).toBe('app')",
        "  expect('import.meta.env.VITE_FLAG').toBe('import.meta.env.VITE_FLAG')",
        '})',
        '',
        "it('整个 import.meta.env 和方括号取值仍是字符串（文档里写明的限制）', () => {",
        "  expect(import.meta.env['VITE_FLAG']).toBe('false')",
        '})',
        '',
      ].join('\n'),
    })
    // 跑测试时只检查类型文件，要先生成好
    await resolveIn(root, conventions())
    const { status, output } = runVitest(root)
    expect(
      output,
      '升级 Vitest 后才失败的话，多半是它改写 import.meta.env 的形状变了：对照 src/features/environment/vitest.ts 的 isVitestMetaEnvironment 改',
    ).toContain('2 passed')
    expect(status).toBe(0)
  })

  it('Vitest 里的替换：只换读取，赋值、自增、delete 的目标和字符串不动', () => {
    const defines = { 'import.meta.env.VITE_FLAG': 'false' }
    const code = [
      'import.meta.env.VITE_FLAG = true',
      'import.meta.env.VITE_FLAG++',
      'delete import.meta.env.VITE_FLAG',
      "console.log('import.meta.env.VITE_FLAG', import.meta.env.VITE_FLAG, import.meta.env.OTHER)",
    ].join('\n')
    expect(replaceEnvironmentDefines(code, '/src/a.ts', defines)).toEqual({
      code: code.replace(', import.meta.env.VITE_FLAG,', ', (false),'),
      // 断言的就是 Rollup 约定的 null
      map: null,
    })
    expect(replaceEnvironmentDefines('import.meta.env.OTHER', '/src/a.ts', defines)).toBeUndefined()
    expect(replaceEnvironmentDefines(code, '/src/a.css', defines)).toBeUndefined()
  })

  it('默认：生成 src/environment.d.ts，读所有要提交的 .env*，不读 *.local', async () => {
    const root = createProject(environmentFiles)
    await resolveIn(root, conventions(), 'build')
    expect(readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')).toBe(
      [
        '// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新',
        '/* eslint @typescript-eslint/naming-convention: "off", jsdoc/no-multi-asterisks: "off" -- 属性名和注释照 .env 里的原样写 */',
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
        '// 只认上面写出来的变量，名字写错时类型检查报错。不在 .env 里的变量，在自己的 .d.ts 里补进 ImportMetaEnv',
        '// prettier-ignore',
        'interface ViteTypeOptions {',
        '  strictImportMetaEnv: unknown',
        '}',
        '',
      ].join('\n'),
    )
  })

  it('变量名写错时类型检查报错；Vite 自带的、项目自己补进 ImportMetaEnv 的照常能用', async () => {
    const root = createProject({
      '.env': 'VITE_PAGE_SIZE=20\n',
      'src/a.ts': [
        'export const size: number = import.meta.env.VITE_PAGE_SIZE',
        'export const mode: string = import.meta.env.MODE',
        'export const sha: string = import.meta.env.VITE_CI_SHA',
        'export const wrong = import.meta.env.VITE_PAGESIZE',
      ].join('\n'),
      'src/ci.d.ts': 'interface ImportMetaEnv {\n  readonly VITE_CI_SHA: string\n}\n',
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          module: 'esnext',
          moduleResolution: 'bundler',
          lib: ['esnext', 'dom'],
          skipLibCheck: true,
          // 临时项目里没有装 vite，指到本包装的那份
          types: [path.join(import.meta.dirname, '../node_modules/vite/client')],
        },
        files: ['src/a.ts', 'src/ci.d.ts', 'src/environment.d.ts'],
      }),
    })
    await resolveIn(root, conventions({ paths: false }), 'build')
    const tsc = path.join(import.meta.dirname, '../node_modules/.bin/tsc')
    const { stdout, status } = spawnSync(tsc, ['-p', root, '--pretty', 'false'], {
      encoding: 'utf8',
    })
    expect(status, stdout).not.toBe(0)
    const errors = stdout.split('\n').filter((line) => line.includes('error TS'))
    expect(errors, stdout).toHaveLength(1)
    expect(errors[0]).toContain('VITE_PAGESIZE')
  })

  it('注释里的 */ 加上转义：不会让生成的文档注释提前结束', async () => {
    const root = createProject({
      '.env': [
        '# 匹配 src/**/*.ts 的文件',
        'VITE_GLOB=x',
        '# 接口',
        '# 路径 /api/*/users',
        'VITE_API=/api',
        '',
      ].join('\n'),
    })
    await resolveIn(root, conventions(), 'build')
    const dts = readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')
    expect(dts).toContain(String.raw`  /** 匹配 src/**\/*.ts 的文件 */`)
    expect(dts).toContain(String.raw`   * 路径 /api/*\/users`)
    // 每个文档注释只在自己的结尾处结束：开头的 lint 设置一处，两个变量各一处
    expect(dts.match(/\*\//g)).toHaveLength(3)
  })

  it('同一个变量在不同 .env 文件里类型不同时，生成联合类型', async () => {
    const root = createProject({ '.env': 'VITE_X=1\n', '.env.staging': 'VITE_X=abc\n' })
    await resolveIn(root, conventions(), 'serve')
    expect(readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')).toContain(
      'readonly VITE_X: number | string',
    )
  })

  it('和 loadEnv 一样展开 .env 里的引用：按展开后的值推断类型', async () => {
    const root = createProject({
      '.env':
        // eslint-disable-next-line no-template-curly-in-string -- .env 里的 ${VAR} 引用，不是模板字符串
        'PORT=3000\nVITE_PORT=${PORT}\nVITE_URL=http://localhost:${PORT}/api\nVITE_ESCAPED=\\${PORT}\n',
    })
    await resolveIn(root, conventions(), 'serve')
    const dts = readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')
    expect(dts).toContain('readonly VITE_PORT: number')
    expect(dts).toContain('readonly VITE_URL: string')
    expect(dts).toContain('readonly VITE_ESCAPED: string')
    expect(dts).not.toContain('readonly PORT')
  })

  it('按模式合并后再展开：.env.<mode> 覆盖 .env，没有自己文件的模式只用 .env', async () => {
    const root = createProject({
      // eslint-disable-next-line no-template-curly-in-string -- .env 里的 ${VAR} 引用，不是模板字符串
      '.env': 'DEBUG=\nVITE_DEBUG=${DEBUG}\n',
      '.env.development': 'DEBUG=true\n',
    })
    await resolveIn(root, conventions(), 'serve')
    expect(readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')).toContain(
      'readonly VITE_DEBUG: boolean | string',
    )
  })

  it('展开时不读 process.env：生成的类型不随本机的 shell 环境变化', async () => {
    vi.stubEnv('REPO_TEST_COUNT', '5')
    try {
      // eslint-disable-next-line no-template-curly-in-string -- .env 里的 ${VAR} 引用，不是模板字符串
      const root = createProject({ '.env': 'VITE_COUNT=${REPO_TEST_COUNT}\n' })
      await resolveIn(root, conventions(), 'serve')
      expect(readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')).toContain(
        'readonly VITE_COUNT: string',
      )
    } finally {
      vi.unstubAllEnvs()
    }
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

  it('Infinity、NaN 保持字符串（JSON 里没有它们）', async () => {
    const root = createProject({
      '.env': 'VITE_INF=Infinity\nVITE_NAN=NaN\nVITE_NEG=-2.5\n',
      'src/main.ts':
        'console.log(import.meta.env.VITE_INF, import.meta.env.VITE_NAN, import.meta.env.VITE_NEG)\n',
    })
    await buildIn(root, conventions())
    expect(readJs(root)).toContain('console.log("Infinity", "NaN", -2.5)')
    const dts = readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')
    expect(dts).toContain('readonly VITE_INF: string')
    expect(dts).toContain('readonly VITE_NAN: string')
  })

  it('拦下：变量名不是合法标识符时报错（Vite 构建也不认这种名字）', async () => {
    const root = createProject({ '.env': 'VITE_A-B=hello\n' })
    await expect(resolveIn(root, conventions(), 'build')).rejects.toThrow(
      '环境变量名 VITE_A-B 不能写成 import.meta.env.VITE_A-B：改成只含字母、数字、下划线的名字，如 VITE_A_B',
    )
  })

  it('拦下：生成类型时报出变量所在的文件', async () => {
    const root = createProject({ '.env.staging': 'VITE_A.B=1\n' })
    await expect(resolveIn(root, conventions(), 'build')).rejects.toThrow(
      '环境变量名 VITE_A.B（.env.staging）不能写成 import.meta.env.VITE_A.B',
    )
  })

  it('拦下：变量删光后旧的类型文件还在时报错，不是生成的同名文件不管', async () => {
    const root = createProject(environmentFiles)
    await resolveIn(root, conventions(), 'build')
    for (const file of ['.env', '.env.production']) rmSync(path.join(root, file))
    await expect(resolveIn(root, conventions(), 'build')).rejects.toThrow(
      '.env 文件里已经没有要生成类型的变量，删掉旧的生成文件 src/environment.d.ts；还要用的话把变量加回 .env',
    )
    writeFileSync(path.join(root, 'src/environment.d.ts'), 'interface ImportMetaEnv {}\n')
    await expect(resolveIn(root, conventions(), 'build')).resolves.toBeDefined()
  })

  it('拦下：子选项名写错、值的类型不对时报错', () => {
    // @ts-expect-error 故意写错的子选项名
    expect(() => conventions({ env: { dtsFile: 'a.d.ts' } })).toThrow(
      'conventions({ env }) 没有选项 "dtsFile"：可用的选项是 dts',
    )
    for (const dts of [true, '', 1]) {
      // @ts-expect-error 故意传错类型
      expect(() => conventions({ env: { dts } })).toThrow(
        'conventions({ env: { dts } }) 要写成非空字符串（类型文件的位置），不生成时写 false',
      )
    }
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

describe('testing', () => {
  it('默认：补上 Vitest 的默认值', async () => {
    const config = await resolveIn(createProject(), conventions())
    expect(config.test).toEqual({
      environment: 'jsdom',
      globals: true,
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/test-setup.ts'],
    })
  })

  it('关闭：不补 test 字段', async () => {
    const config = await resolveIn(createProject(), conventions({ testing: false }))
    expect(config.test).toBeUndefined()
  })

  it('拦下：写了选项对象时报错（没有子选项，改默认值写原生的 test 字段）', () => {
    // @ts-expect-error testing 只接受布尔值
    expect(() => conventions({ testing: {} })).toThrow(
      'conventions({ testing }) 只接受 true / false',
    )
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
