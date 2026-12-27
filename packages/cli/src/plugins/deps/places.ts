/** 版本写在哪一处，和依赖怎么对上 */

import type { Place } from './types.ts'
import type { Declaration } from './declarations.ts'

import { isIndirect } from './ranges.ts'
import { catalogOf } from './declarations.ts'

/** `place` 是不是这条依赖写版本的地方 */
export function isPlaceOf(place: Place, { field, owner, specifier }: Declaration): boolean {
  return 'catalog' in place
    ? place.catalog === catalogOf(specifier)
    : place.dir === owner.dir && place.field === field && !isIndirect(specifier)
}
