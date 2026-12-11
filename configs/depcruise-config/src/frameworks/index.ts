import type { Framework, FrameworkPreset } from '../types.ts'

import { vue } from './vue.ts'
import { react } from './react.ts'

/** 各框架的分层定义：新增框架时在 frameworks/ 下加一个文件，并登记在这里 */
export const FRAMEWORKS = { react, vue } as const satisfies Record<Framework, FrameworkPreset>
