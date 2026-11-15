/** 「包」页面的数据结构：由 .vitepress/packages/ 在构建时生成，列表页和详情页共用 */

/** 包提供的模块格式 */
export type ModuleFormat = 'ESM' | 'CJS'

export interface PackageSummary {
  /** 完整包名，如 `@scope/eslint-config` */
  name: string
  /** 详情页路径中的名字：去掉 scope，如 `eslint-config` */
  slug: string
  /** 包的 scope，如 `@scope`；没有 scope 时为 undefined */
  scope: string | undefined
  /** dist-tags.latest 指向的版本 */
  version: string
  description: string | undefined
  keywords: string[]
  license: string | undefined
  /** package.json 的 author 中的名字 */
  author: string | undefined
  /** 最新版本的发布时间，ISO 8601 */
  publishedAt: string
  /** 最新版本的废弃原因；没有废弃时为 undefined */
  deprecated: string | undefined
  /** 最新版本解包后的总字节数 */
  unpackedSize: number
}

export interface PackageVersionView {
  version: string
  publishedAt: string
  /** 指向这个版本的 dist-tag */
  tags: string[]
  /** 废弃原因；没有废弃时为 undefined */
  deprecated: string | undefined
}

/** 依赖的一组：dependencies、peerDependencies 等 */
export interface DependencyGroup {
  /** package.json 中的字段名 */
  field: string
  /** 包名 → 版本范围 */
  entries: Record<string, string>
}

export interface PackageDetail extends PackageSummary {
  /** README 渲染后的 HTML；包里没有 README 时为 undefined */
  readmeHtml: string | undefined
  homepage: string | undefined
  repositoryUrl: string | undefined
  /** 包在 registry 网页上的地址 */
  registryWebUrl: string | undefined
  /** 包所在项目的文档站（GitLab Pages）地址 */
  pagesUrl: string | undefined
  /** 是否带类型声明 */
  hasTypes: boolean
  moduleFormats: ModuleFormat[]
  /** 最新版本的文件数 */
  fileCount: number
  /** 非空的依赖组，按 dependencies、peerDependencies、optionalDependencies、devDependencies 排列 */
  dependencies: DependencyGroup[]
  engines: Record<string, string>
  /** 全部版本，新的在前 */
  versions: PackageVersionView[]
  /** 安装这个包需要写进 .npmrc 的内容 */
  npmrc: string
}

/** 接入 registry 的配置，列表页展示给使用方 */
export interface RegistryInfo {
  /** 包的 scope，如 `@scope` */
  scopes: string[]
  registryUrl: string
  /** 私有 registry 需要的 token 配置行 */
  authLine: string | undefined
}

export type PackagesData =
  | {
      status: 'ok'
      registry: RegistryInfo
      packages: PackageSummary[]
      /** 数据生成时间，ISO 8601 */
      generatedAt: string
    }
  | { status: 'unconfigured' }
