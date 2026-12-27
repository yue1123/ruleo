/**
 * 包数据源的接口，目前只有 npmjs.com 一个实现（npm.ts）。
 * 只负责「有哪些包、哪些版本、怎么下载 tarball」；描述和 README 统一从 tarball 读（见 index.ts）。
 */

export interface SourceVersion {
  version: string
  /** 发布时间，ISO 8601 */
  publishedAt: string
  /** 废弃原因；没有废弃时为 undefined */
  deprecated: string | undefined
}

export interface SourcePackage {
  /** 完整包名，如 `@scope/name` */
  name: string
  /** dist-tag → 版本，如 `{ latest: '1.1.0', next: '2.0.0-beta.0' }` */
  distTags: Record<string, string>
  /** 全部版本，新的在前 */
  versions: SourceVersion[]
  /** 包在 registry 网页上的地址 */
  webUrl: string
  /** 下载某个版本的 tarball */
  fetchTarball: (version: string) => Promise<Uint8Array>
}

/** 页面上展示的版本：latest 指向的版本不在可见版本里时，退回最新发布的版本；没有可见版本时为 undefined */
export function latestVersion(
  distributionTags: Record<string, string>,
  versions: SourceVersion[],
): string | undefined {
  const tagged = distributionTags.latest
  return versions.some((entry) => entry.version === tagged) ? tagged : versions[0]?.version
}

export interface PackageSource {
  list: () => Promise<SourcePackage[]>
}
