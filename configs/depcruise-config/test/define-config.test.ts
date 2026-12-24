/**
 * defineConfig 的选项：替换内置规则、合并 options、参数校验。
 */

import { it, expect, describe } from 'vitest'

import type { Framework } from '../src/index.ts'

import { MODULE, cruise, packages, importValue } from './helpers.ts'
import { ruleNames, defineConfig, builtInOptions } from '../src/index.ts'

type Config = ReturnType<typeof defineConfig>

/** 配置里生效的规则名 */
const namesOf = (config: Config) => config.forbidden!.map((rule) => rule.name)

function ruleOf(config: Config, name: string) {
  return config.forbidden!.find((rule) => rule.name === name)!
}

describe('defineConfig', () => {
  it('forbidden 里同名的规则整条替换内置规则', () => {
    const violations = cruise(
      { 'src/api/index.ts': MODULE, 'src/components/Button.ts': importValue('../api/index') },
      { forbidden: [{ name: 'components-not-to-api', severity: 'ignore', from: {}, to: {} }] },
    )
    expect(violations).toEqual([])
  })

  it('forbidden 里的新规则追加在内置规则之后', () => {
    const config = defineConfig({
      framework: 'vue',
      forbidden: [{ name: 'no-lodash', severity: 'error', from: {}, to: { path: '^lodash' } }],
    })
    // 没写 httpPackage 时 http-package-only-in-api 不生效，不在配置里
    const active = ruleNames('vue').filter((name) => name !== 'http-package-only-in-api')
    expect(namesOf(config)).toEqual([...active, 'no-lodash'])
  })

  it('options 与内置选项浅合并', () => {
    const config = defineConfig({ framework: 'vue', options: { exclude: { path: 'generated' } } })
    expect(config.options!.exclude).toEqual({ path: 'generated' })
    expect(config.options!.tsPreCompilationDeps).toBe(true)
  })

  it('builtInOptions 就是内置的选项，可以取出来在某个字段上追加', () => {
    const builtIn = builtInOptions({ sourceDirectory: 'app', tsConfig: 'tsconfig.app.json' })
    expect(
      defineConfig({ framework: 'vue', sourceDirectory: 'app', tsConfig: 'tsconfig.app.json' })
        .options,
    ).toEqual(builtIn)
    const config = defineConfig({
      framework: 'vue',
      sourceDirectory: 'app',
      options: { doNotFollow: { path: [...builtIn.doNotFollow.path, '^app/generated/'] } },
    })
    expect(config.options!.doNotFollow).toEqual({
      path: [...builtIn.doNotFollow.path, '^app/generated/'],
    })
  })

  it('tsConfig 可以指定其他文件', () => {
    const config = defineConfig({ framework: 'vue', tsConfig: 'tsconfig.app.json' })
    expect(config.options!.tsConfig).toEqual({ fileName: 'tsconfig.app.json' })
  })

  it('不支持的 framework 直接报错', () => {
    expect(() => defineConfig({ framework: 'svelte' as Framework })).toThrow('不支持的 framework')
  })

  it('每个框架的规则名不重复', () => {
    for (const framework of ['vue', 'react'] as const) {
      const names = ruleNames(framework)
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it.each(['vue', 'react'] as const)('%s：每条内置规则都写了 comment', (framework) => {
    // 打开 httpPackage，要写选项才有的规则也查到
    const config = defineConfig({ framework, httpPackage: 'packages/http' })
    const silent = config.forbidden!.filter((rule) => !rule.comment?.trim())
    expect(
      silent.map((rule) => rule.name),
      '给这些规则写 comment：它就是违规时的报错，要写明为什么不行、应该怎么改',
    ).toEqual([])
  })
})

describe('rules：按规则名关闭或调整级别', () => {
  const FILES = {
    'src/api/index.ts': MODULE,
    'src/components/Button.ts': importValue('../api/index'),
  }

  it("'off' 关闭规则：配置里不再有它，也不再报", () => {
    const config = defineConfig({ framework: 'vue', rules: { 'components-not-to-api': 'off' } })
    expect(namesOf(config)).not.toContain('components-not-to-api')
    expect(cruise(FILES, { rules: { 'components-not-to-api': 'off' } })).toEqual([])
  })

  it('调整级别时规则内容沿用包里的定义', () => {
    const builtIn = defineConfig({ framework: 'vue' }).forbidden!
    const adjusted = defineConfig({
      framework: 'vue',
      rules: { 'no-unused-files': 'error' },
    }).forbidden!
    const before = builtIn.find((rule) => rule.name === 'no-unused-files')!
    const after = adjusted.find((rule) => rule.name === 'no-unused-files')!
    expect(before.severity).toBe('warn')
    expect(after).toEqual({ ...before, severity: 'error' })
  })

  it('降为警告后照样报出来，级别是 warn', () => {
    const config = defineConfig({ framework: 'vue', rules: { 'components-not-to-api': 'warn' } })
    expect(ruleOf(config, 'components-not-to-api').severity).toBe('warn')
    expect(cruise(FILES, { rules: { 'components-not-to-api': 'warn' } })).toEqual([
      'src/components/Button.ts -> src/api/index.ts (components-not-to-api)',
    ])
  })

  it('也能调整 forbidden 里追加的规则', () => {
    const config = defineConfig({
      framework: 'vue',
      forbidden: [{ name: 'no-lodash', severity: 'error', from: {}, to: { path: '^lodash' } }],
      rules: { 'no-lodash': 'off' },
    })
    expect(namesOf(config)).not.toContain('no-lodash')
  })

  it('写了不存在的规则名直接报错，并列出可用的规则（给没有类型检查的 .mjs 配置兜底）', () => {
    expect(() =>
      // @ts-expect-error 规则名拼错在类型检查时就会报错
      defineConfig({ framework: 'vue', rules: { 'views-not-to-other-view': 'off' } }),
    ).toThrow(/不存在的规则：views-not-to-other-view。可用的规则：.*views-not-to-other-views/)
  })
})

describe('rules 的对象写法：调整级别、追加例外', () => {
  // 内置规则都有 to；dependency-cruiser 的规则类型里有一种用 module 代替 to，所以要先断言
  const pathNotOf = (rule: unknown) => (rule as { to: { pathNot?: string[] } }).to.pathNot

  it('exclude.to：no-unused-files 不报被排除目录下的文件，其他未使用的文件照报', () => {
    const files = {
      'src/main.ts': "import { value } from './utils/used'\n\nexport const copy = value\n",
      'src/utils/used.ts': MODULE,
      'src/utils/unused.ts': MODULE,
      'src/modules/loaded-by-glob.ts': MODULE,
    }
    expect(cruise(files)).toEqual([
      'src/modules/loaded-by-glob.ts -> src/modules/loaded-by-glob.ts (no-unused-files)',
      'src/utils/unused.ts -> src/utils/unused.ts (no-unused-files)',
    ])
    expect(
      cruise(files, { rules: { 'no-unused-files': { exclude: { to: ['^src/modules/'] } } } }),
    ).toEqual(['src/utils/unused.ts -> src/utils/unused.ts (no-unused-files)'])
  })

  it('exclude.to：not-to-unresolvable 放过额外的虚拟模块', () => {
    const files = { 'src/utils/a.ts': importValue('#imports') }
    expect(cruise(files)).toEqual(['src/utils/a.ts -> #imports (not-to-unresolvable)'])
    expect(
      cruise(files, { rules: { 'not-to-unresolvable': { exclude: { to: ['^#imports$'] } } } }),
    ).toEqual([])
  })

  it('exclude.from：not-to-dev-dep 放过只在开发时加载的目录', () => {
    const files = {
      ...packages({ devDependencies: ['vconsole'] }),
      'src/debug/console.ts': importValue('vconsole'),
      'src/utils/a.ts': importValue('vconsole'),
    }
    expect(
      cruise(files, { rules: { 'not-to-dev-dep': { exclude: { from: ['^src/debug/'] } } } }),
    ).toEqual(['src/utils/a.ts -> node_modules/vconsole/index.js (not-to-dev-dep)'])
  })

  it('例外追加在内置例外后面，内置的仍然保留', () => {
    const builtIn = ruleOf(defineConfig({ framework: 'vue' }), 'no-unused-files')
    const adjusted = ruleOf(
      defineConfig({
        framework: 'vue',
        rules: { 'no-unused-files': { exclude: { to: ['^src/modules/'] } } },
      }),
      'no-unused-files',
    )
    expect(pathNotOf(adjusted)).toEqual([...pathNotOf(builtIn)!, '^src/modules/'])
    // 除了 to.pathNot，其余都和内置规则一样
    expect({ ...adjusted, to: undefined }).toEqual({ ...builtIn, to: undefined })
  })

  it('原来没有 pathNot 的规则，例外成为第一个 pathNot', () => {
    const rule = ruleOf(
      defineConfig({
        framework: 'vue',
        rules: { 'not-to-dev-dep': { exclude: { to: ['^node_modules/msw/'] } } },
      }),
      'not-to-dev-dep',
    )
    expect(pathNotOf(rule)).toEqual(['^node_modules/msw/'])
  })

  it('不写 severity 时沿用原来的级别；写了就改级别', () => {
    const keep = defineConfig({
      framework: 'vue',
      rules: { 'no-unused-files': { exclude: { to: ['^x/'] } } },
    })
    const change = defineConfig({
      framework: 'vue',
      rules: { 'no-unused-files': { severity: 'error' } },
    })
    expect(ruleOf(keep, 'no-unused-files').severity).toBe('warn')
    expect(ruleOf(change, 'no-unused-files').severity).toBe('error')
  })

  it("severity: 'off' 和字符串 'off' 一样关闭规则", () => {
    const config = defineConfig({ framework: 'vue', rules: { 'no-circular': { severity: 'off' } } })
    expect(namesOf(config)).not.toContain('no-circular')
  })

  it('例外的正则写错时直接报错，指出是哪条规则的哪一侧', () => {
    expect(() =>
      defineConfig({
        framework: 'vue',
        rules: { 'no-unused-files': { exclude: { to: ['^src/(modules/'] } } },
      }),
    ).toThrow("rules['no-unused-files'].exclude.to 里的正则写错了：^src/(modules/")
  })

  describe('没有 to 的规则（forbidden 里追加的 dependents 规则）', () => {
    const DEPENDENTS_RULE = {
      name: 'single-user',
      severity: 'error' as const,
      module: { path: '^src/utils/', numberOfDependentsLessThan: 2 },
      from: {},
    }

    it('exclude.to 追加到 module 上', () => {
      const config = defineConfig({
        framework: 'vue',
        forbidden: [DEPENDENTS_RULE],
        rules: { 'single-user': { exclude: { to: ['^src/utils/shared/'] } } },
      })
      expect(ruleOf(config, 'single-user')).toEqual({
        ...DEPENDENTS_RULE,
        module: { ...DEPENDENTS_RULE.module, pathNot: ['^src/utils/shared/'] },
      })
    })

    it('exclude.from 照常追加', () => {
      const config = defineConfig({
        framework: 'vue',
        forbidden: [DEPENDENTS_RULE],
        rules: { 'single-user': { exclude: { from: ['^src/legacy/'] } } },
      })
      expect(ruleOf(config, 'single-user')).toEqual({
        ...DEPENDENTS_RULE,
        from: { pathNot: ['^src/legacy/'] },
      })
    })
  })

  describe('只看文件放在哪的规则（no-vue-in-logic-layers）', () => {
    it('exclude.to 放过某些文件，其他的照报', () => {
      const files = { 'src/stores/Dialog.vue': '', 'src/stores/legacy/Old.vue': '' }
      expect(
        cruise(files, {
          rules: { 'no-vue-in-logic-layers': { exclude: { to: ['^src/stores/legacy/'] } } },
        }).filter((violation) => violation.includes('no-vue-in-logic-layers')),
      ).toEqual(['src/stores/Dialog.vue -> src/stores/Dialog.vue (no-vue-in-logic-layers)'])
    })

    it('写 exclude.from 不会生效，直接报错，第一句说怎么改', () => {
      expect(() =>
        defineConfig({
          framework: 'vue',
          rules: { 'no-vue-in-logic-layers': { exclude: { from: ['^src/components/'] } } },
        }),
      ).toThrow(/^请把 rules\['no-vue-in-logic-layers'\]\.exclude\.from 改成 exclude\.to/)
    })
  })

  it('写错字段名时报类型错误', () => {
    const wrongExcludeKey = () =>
      defineConfig({
        framework: 'vue',
        // @ts-expect-error exclude 只有 from 和 to
        rules: { 'no-circular': { exclude: { files: ['^x/'] } } },
      })
    const wrongSeverityKey = () =>
      defineConfig({
        framework: 'vue',
        // @ts-expect-error 字段是 severity 不是 level
        rules: { 'no-circular': { level: 'warn' } },
      })
    expect(wrongExcludeKey).not.toThrow()
    expect(wrongSeverityKey).not.toThrow()
  })
})

describe('httpPackage：请求层本地包的目录', () => {
  const names = (options: Parameters<typeof defineConfig>[0]) => namesOf(defineConfig(options))

  it('写了才有 http-package-only-in-api', () => {
    expect(names({ framework: 'vue' })).not.toContain('http-package-only-in-api')
    expect(names({ framework: 'vue', httpPackage: 'packages/http' })).toContain(
      'http-package-only-in-api',
    )
  })

  it('没写 httpPackage 时，rules 里调整 http-package-only-in-api 也不报错', () => {
    expect(
      names({ framework: 'vue', rules: { 'http-package-only-in-api': 'warn' } }),
    ).not.toContain('http-package-only-in-api')
  })

  it('目录开头的 ./ 和结尾的 / 去掉，报错里写的是目录', () => {
    const config = defineConfig({ framework: 'vue', httpPackage: './packages/http/' })
    const rule = ruleOf(config, 'http-package-only-in-api')
    expect(rule).toMatchObject({ to: { path: '^packages/http/' } })
    expect(rule.comment).toContain('请求包 packages/http/ 只能在 api/ 里引用')
  })

  it.each([
    ['包名', '@local/http', '不是包名'],
    ['绝对路径', '/repo/packages/http', '相对运行 depcruise 的目录'],
    ['Windows 路径', String.raw`packages\http`, '用 / 分隔'],
    ['空字符串', '', '相对运行 depcruise 的目录'],
  ])('写成%s时报错', (_, httpPackage, message) => {
    expect(() => defineConfig({ framework: 'vue', httpPackage })).toThrow(message)
  })
})
