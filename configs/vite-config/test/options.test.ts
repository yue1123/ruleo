import { it, expect, describe } from 'vitest'

import type { AnalyzeOptions } from '../src/index.ts'

import { conventions } from '../src/index.ts'
import { resolveFeature } from '../src/options.ts'
import { missingDefaults } from '../src/shared/defaults.ts'

describe('选项校验', () => {
  it.each([
    // eslint-disable-next-line unicorn/no-null -- 测的就是传 null 的情况
    ['null', null],
    ['数组', [{ legacy: true }]],
    ['字符串', 'legacy'],
  ])('参数不是对象（%s）时报错', (_label, value) => {
    // @ts-expect-error 故意传非对象
    expect(() => conventions(value)).toThrow(
      'conventions() 的参数必须是对象，例如 conventions({ legacy: true })',
    )
  })

  it('不传参数时用默认选项，不报错', () => {
    expect(() => conventions()).not.toThrow()
  })

  it('选项名写错时报错，并列出可用的选项', () => {
    // @ts-expect-error 故意写错的选项名
    expect(() => conventions({ legcy: true })).toThrow(
      'conventions() 没有选项 "legcy"：可用的选项是 paths、env、metadata、i18nImages、chunkReload、testing、legacy、compression、analyze、fileRoutes',
    )
  })

  it('只接受布尔值的选项传了对象时报错', () => {
    // @ts-expect-error metadata 只接受布尔值
    expect(() => conventions({ metadata: {} })).toThrow(
      'conventions({ metadata }) 只接受 true / false',
    )
  })

  it('值既不是布尔值也不是对象时报错', () => {
    // @ts-expect-error 故意传字符串
    expect(() => conventions({ legacy: 'yes' })).toThrow(
      'conventions({ legacy }) 只接受 true / false 或选项对象',
    )
  })

  it('合法的写法不报错', () => {
    expect(() =>
      conventions({
        paths: false,
        env: { dts: 'types/environment.d.ts' },
        legacy: true,
        analyze: undefined,
      }),
    ).not.toThrow()
  })
})

describe('resolveFeature', () => {
  it('没写时按默认开关', () => {
    expect(resolveFeature('env', undefined)).toEqual({})
    expect(resolveFeature('legacy', undefined)).toBeUndefined()
  })

  it('false 关闭、true 开启且不带子选项、对象原样返回', () => {
    expect(resolveFeature('env', false)).toBeUndefined()
    expect(resolveFeature('legacy', true)).toEqual({})
    expect(resolveFeature<AnalyzeOptions>('analyze', { open: true })).toEqual({ open: true })
  })
})

describe('missingDefaults：只补用户没写的字段', () => {
  it('逐层比较普通对象，标量和数组以用户为准', () => {
    expect(
      missingDefaults(
        { test: { globals: false, setupFiles: [] } },
        { test: { globals: true, environment: 'jsdom', setupFiles: ['./a.ts'] } },
      ),
    ).toEqual({ test: { environment: 'jsdom' } })
  })

  it('全都写了时返回 undefined', () => {
    expect(
      missingDefaults({ resolve: { tsconfigPaths: false } }, { resolve: { tsconfigPaths: true } }),
    ).toBeUndefined()
  })
})
