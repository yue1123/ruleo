import { defineRules } from './define.ts'

/**
 * 禁止循环依赖。只看运行时的依赖：环上任意一条是纯类型引用（`import type`）时不报，
 * 这样的环编译后就不存在了（分层规则仍然检查类型引用，见 options.ts 的 tsPreCompilationDeps）。
 */
export const circularRules = defineRules([
  {
    name: 'no-circular',
    severity: 'error',
    comment: '存在循环依赖，请把共同依赖的部分抽到更低的层。',
    from: {},
    to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
  },
])
