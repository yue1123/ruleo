/**
 * 环境变量的选项：类型、默认值和校验。
 */

import { ConventionsError } from '../../shared/errors.ts'
import { assertKnownOptions } from '../../shared/options.ts'

export interface EnvironmentOptions {
  /**
   * 生成类型文件的位置（相对项目根目录），`false` 不生成
   * @default 'src/environment.d.ts'
   */
  dts?: false | string
}

/** 子选项名写错（如 `dtsFile`）、值的类型不对时直接报错，不静默忽略；通过后补上默认值 */
export function resolveEnvironmentOptions(
  options: EnvironmentOptions,
): Required<EnvironmentOptions> {
  assertKnownOptions('conventions({ env })', options, ['dts'])
  const { dts } = options
  if (dts !== undefined && dts !== false && (typeof dts !== 'string' || dts === '')) {
    throw new ConventionsError(
      'conventions({ env: { dts } }) 要写成非空字符串（类型文件的位置），不生成时写 false',
    )
  }
  return { dts: dts ?? 'src/environment.d.ts' }
}
