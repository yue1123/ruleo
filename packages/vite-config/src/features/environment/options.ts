/**
 * 环境变量的选项：类型、默认值和校验。
 */

import { ConventionsError } from '../../shared/errors.ts'

export interface EnvironmentOptions {
  /**
   * 生成类型文件的位置（相对项目根目录），`false` 不生成
   * @default 'src/environment.d.ts'
   */
  dts?: false | string
}

export interface ResolvedEnvironmentOptions {
  dts: false | string
}

const OPTION_NAMES = ['dts']

/** 子选项名写错（如 `dtsFile`）、值的类型不对时直接报错，不静默忽略；通过后补上默认值 */
export function resolveEnvironmentOptions(options: EnvironmentOptions): ResolvedEnvironmentOptions {
  for (const [key, value] of Object.entries(options)) {
    if (!OPTION_NAMES.includes(key)) {
      throw new ConventionsError(
        `conventions({ env }) 没有选项 "${key}"：可用的选项是 ${OPTION_NAMES.join('、')}`,
      )
    }
    if (value !== undefined && value !== false && (typeof value !== 'string' || value === '')) {
      throw new ConventionsError(
        `conventions({ env: { ${key} } }) 要写成非空字符串（类型文件的位置），不生成时写 false`,
      )
    }
  }
  return { dts: options.dts ?? 'src/environment.d.ts' }
}
