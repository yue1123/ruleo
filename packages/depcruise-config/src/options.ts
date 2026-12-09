import type { ICruiseOptions } from 'dependency-cruiser'

import { testFiles, escapeRegExp, trimDirectory } from './patterns.ts'

/**
 * 内置的解析和遍历选项，与具体框架无关。`defineConfig` 的 `options` 与它浅合并：写了哪个字段就整个替换内置的那个字段。
 * 只想在某个字段上追加时，从这里取内置值再拼上自己的（`sourceDirectory`、`tsConfig` 和 defineConfig 里写的保持一致）：
 *
 * ```ts
 * const builtIn = builtInOptions()
 * export default defineConfig({
 *   framework: 'vue',
 *   options: { doNotFollow: { path: [...builtIn.doNotFollow.path, '^src/generated/'] } },
 * })
 * ```
 */
export function builtInOptions({
  sourceDirectory = 'src',
  tsConfig = 'tsconfig.json',
}: { sourceDirectory?: string; tsConfig?: string } = {}) {
  return {
    doNotFollow: {
      path: [
        'node_modules',
        // 测试文件留在依赖图里（not-to-test 要看到「谁引用了测试文件」），但不看它们自己的依赖：测试不受分层等规则约束
        testFiles(escapeRegExp(trimDirectory(sourceDirectory))),
        // 包外的文件（monorepo 里经 workspace 引用的其他包）由各包自己检查
        String.raw`^\.\./`,
      ],
    },
    tsConfig: { fileName: tsConfig },
    // 看编译前的依赖：不开时 `import type` 编译后消失，类型引用的越层查不出来
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      // 带上 types（dependency-cruiser 推荐的写法）：msw 的 `msw/browser` 写了 `"node": null`、`msw/node` 写了 `"browser": null`，
      // 只按 node / browser 选总有一个解析不到；按 exports 里写在最前面的 types 选，两个都能解析到
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  } satisfies ICruiseOptions
}
