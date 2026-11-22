import { it, expect, describe } from 'vitest'

import type { AnalyzeOptions } from '../src/index.ts'

import { conventions } from '../src/index.ts'
import { resolveFeature } from '../src/options.ts'
import { missingDefaults } from '../src/defaults.ts'

describe('选项校验', () => {
  it('选项名写错时报错，并列出可用的选项', () => {
    // @ts-expect-error 故意写错的选项名
    expect(() => conventions({ legcy: true })).toThrow(
      'conventions() 没有选项 "legcy"：可用的选项是 paths、env、metadata、i18nImages、legacy、compression、analyze',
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
    expect(resolveFeature('env', undefined, { dts: 'a' })).toEqual({ dts: 'a' })
    expect(resolveFeature('legacy', undefined)).toBeUndefined()
  })

  it('false 关闭、true 用默认选项、对象浅合并且用户优先', () => {
    expect(resolveFeature('env', false, { dts: 'a' })).toBeUndefined()
    expect(resolveFeature('legacy', true, { modernPolyfills: true })).toEqual({
      modernPolyfills: true,
    })
    expect(
      resolveFeature<AnalyzeOptions>('analyze', { open: true }, { open: false, gzipSize: true }),
    ).toEqual({
      open: true,
      gzipSize: true,
    })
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
