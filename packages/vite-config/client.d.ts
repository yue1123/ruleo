/**
 * conventions({ metadata }) 注入的全局常量的类型。
 * 使用方在应用 tsconfig 的 `compilerOptions.types` 里加上 `"@ruleo/vite-config/client"`。
 * 不要在 src/ 里写 `/// <reference types>`：依赖检查（not-to-unresolvable）解析不到只有类型的导出
 */

// eslint-disable-next-line @typescript-eslint/naming-convention -- 双下划线是 Vite define 常量的惯例，一眼能看出是构建时替换的值
declare const __APP_METADATA__: {
  /** 应用 package.json 的 version */
  readonly version: string
  /** 构建（或启动 dev server）的时间，ISO 8601 */
  readonly buildTime: string
  /** git commit 短哈希，不在 git 仓库里构建时没有 */
  readonly commit?: string
}
