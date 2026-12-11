/**
 * 接口 mock 的规则（rules/mocks.ts）：每条至少一个「拦下」和一个「放行」，每个例外都有用例。
 */

import { it, expect, describe } from 'vitest'

import { MODULE, cruise, packages, importType, importValue, vueComponent } from './helpers.ts'

const MSW = packages({ devDependencies: ['msw'] })

describe('not-to-mocks：业务代码不引用 mocks/', () => {
  it.each([
    ['src/api/user.ts', '@/mocks/handlers'],
    ['src/composables/useUser.ts', '@/mocks/handlers'],
    ['src/App.vue', '@/mocks/handlers'],
  ])('%s 引用 %s', (file, specifier) => {
    const source = file.endsWith('.vue')
      ? vueComponent(`import { value } from '${specifier}'\nconst copy = value\n`)
      : importValue(specifier)
    const violations = cruise({ 'src/mocks/handlers.ts': MODULE, [file]: source })
    expect(violations).toEqual([`${file} -> src/mocks/handlers.ts (not-to-mocks)`])
  })

  it.each([
    [
      '入口 main.ts 在开发环境动态加载',
      'src/main.ts',
      "if (import.meta.env.DEV) {\n  await import('./mocks/handlers')\n}\nexport {}\n",
    ],
    [
      'React 的入口 main.tsx 在开发环境动态加载',
      'src/main.tsx',
      "if (import.meta.env.DEV) {\n  await import('./mocks/handlers')\n}\nexport {}\n",
    ],
    ['测试文件', 'src/api/user.test.ts', importValue('@/mocks/handlers')],
    ['测试初始化文件', 'src/test-setup.ts', "import '@/mocks/handlers'\n"],
    ['mocks/ 内部互相引用', 'src/mocks/browser.ts', importValue('./handlers')],
  ])('%s', (_, file, source) => {
    expect(cruise({ 'src/mocks/handlers.ts': MODULE, [file]: source })).toEqual([])
  })
})

describe('mocks-only-dynamic-in-entry：入口文件只能动态加载 mocks/', () => {
  it.each([
    ['main.ts 静态 import', 'src/main.ts', importValue('./mocks/handlers')],
    ['main.tsx 静态 import', 'src/main.tsx', importValue('./mocks/handlers')],
    ['main.ts 只引用类型', 'src/main.ts', importType('./mocks/handlers')],
  ])('%s', (_, file, source) => {
    expect(cruise({ 'src/mocks/handlers.ts': MODULE, [file]: source })).toEqual([
      `${file} -> src/mocks/handlers.ts (mocks-only-dynamic-in-entry)`,
    ])
  })

  it('业务代码动态加载 mocks/ 仍由 not-to-mocks 拦下', () => {
    const source = "export async function load() {\n  return import('@/mocks/handlers')\n}\n"
    expect(
      cruise({ 'src/mocks/handlers.ts': MODULE, 'src/composables/useMock.ts': source }),
    ).toEqual(['src/composables/useMock.ts -> src/mocks/handlers.ts (not-to-mocks)'])
  })
})

describe('msw-only-in-mocks：msw 只在 mocks/ 和测试里用', () => {
  it.each(['src/api/user.ts', 'src/utils/a.ts', 'src/main.ts'])('%s 引用 msw', (file) => {
    const violations = cruise({ ...MSW, [file]: importValue('msw') })
    expect(violations).toContain(`${file} -> node_modules/msw/index.js (msw-only-in-mocks)`)
  })

  it.each([
    ['mocks/', 'src/mocks/handlers.ts'],
    ['测试文件', 'src/api/user.test.ts'],
    ['测试初始化文件', 'src/test-setup.ts'],
  ])('%s', (_, file) => {
    expect(cruise({ ...MSW, [file]: importValue('msw') })).toEqual([])
  })
})

describe('mocks-only-to-api-types-utils：mocks/ 只引用 api、types、utils', () => {
  it.each(['src/composables/useUser.ts', 'src/stores/user.ts'])('mocks/ 引用 %s', (target) => {
    const violations = cruise({
      [target]: MODULE,
      'src/mocks/handlers.ts': importValue(
        `@/${target.replace(/^src\//, '').replace(/\.ts$/, '')}`,
      ),
    })
    expect(violations).toEqual([
      `src/mocks/handlers.ts -> ${target} (mocks-only-to-api-types-utils)`,
    ])
  })

  it.each([
    ['api（DTO 类型）', 'src/api/user.ts'],
    ['types', 'src/types/user.ts'],
    ['utils', 'src/utils/id.ts'],
    ['mocks/ 内部', 'src/mocks/data.ts'],
  ])('引用 %s', (_, target) => {
    const violations = cruise({
      [target]: MODULE,
      'src/mocks/handlers.ts': importValue(
        `@/${target.replace(/^src\//, '').replace(/\.ts$/, '')}`,
      ),
    })
    expect(violations).toEqual([])
  })

  it('React 预设：api 层的别名 services/ 也可以引用', () => {
    const violations = cruise(
      { 'src/services/user.ts': MODULE, 'src/mocks/handlers.ts': importValue('@/services/user') },
      { framework: 'react' },
    )
    expect(violations).toEqual([])
  })
})
