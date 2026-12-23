// 样例：@ruleo/vite-config 的 env 实际生成的文件（下面原样照抄）。属性名来自 .env 的变量名和 JSON 值的键名，
// 注释也是从 .env 抄来的，文件里自带的 lint 设置关掉了查它们的两条规则：应当零报错

// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新
/* eslint @typescript-eslint/naming-convention: "off", jsdoc/no-multi-asterisks: "off" -- 属性名和注释照 .env 里的原样写 */

// prettier-ignore
interface ImportMetaEnv {
  /**
   * 接口配置（JSON，键名跟后端一致）
   * * base_url：接口地址
   * * retry-times：重试次数
   */
  readonly VITE_API_CONFIG: {
    readonly base_url: string
    readonly nested: {
      readonly page_size: number
    }
    readonly "retry-times": number
  }
  /** 是否用 MSW 模拟接口（src/mocks/handlers.ts），只在开发环境生效 */
  readonly VITE_ENABLE_MOCK: boolean
  readonly VITE_Feature_x: boolean
  /** 大小写混写的变量名 */
  readonly VITE_apiUrl: string
}

// 只认上面写出来的变量，名字写错时类型检查报错。不在 .env 里的变量，在自己的 .d.ts 里补进 ImportMetaEnv
// prettier-ignore
interface ViteTypeOptions {
  strictImportMetaEnv: unknown
}
