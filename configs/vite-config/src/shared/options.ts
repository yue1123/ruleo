/**
 * 选项名的校验：`conventions()` 和各功能的子选项共用，写错名字直接报错，不静默忽略。
 */

import { ConventionsError } from './errors.ts'

/** `options` 里有 `names` 之外的键时报错；`scope` 是报错里的写法，如 `conventions({ env })` */
export function assertKnownOptions(scope: string, options: object, names: readonly string[]): void {
  for (const key of Object.keys(options)) {
    if (!names.includes(key)) {
      throw new ConventionsError(`${scope} 没有选项 "${key}"：可用的选项是 ${names.join('、')}`)
    }
  }
}
