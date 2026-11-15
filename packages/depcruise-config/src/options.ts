import type { ICruiseOptions } from 'dependency-cruiser'

import { TEST_FILES } from './patterns.ts'

/** 解析和遍历的选项，与具体框架无关 */
export function cruiseOptions(tsConfig: string): ICruiseOptions {
  return {
    doNotFollow: {
      path: [
        'node_modules',
        // 测试文件留在依赖图里（not-to-test 要看到「谁引用了测试文件」），但不看它们自己的依赖：测试不受分层等规则约束
        TEST_FILES,
        // 包外的文件（monorepo 里经 workspace 引用的其他包）由各包自己检查
        String.raw`^\.\./`,
      ],
    },
    tsConfig: { fileName: tsConfig },
    // 看编译前的依赖：不开时 `import type` 编译后消失，类型引用的越层查不出来
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  }
}
