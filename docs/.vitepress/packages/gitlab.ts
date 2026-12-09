/**
 * GitLab 包注册表数据源。
 *
 * - 包和版本：`GET /groups/:id/packages?package_type=npm`（每个版本一行，含子 group）
 * - dist-tags、废弃信息、tarball 地址：group 级 npm 端点 `GET /groups/:id/-/packages/npm/:name`
 * - 项目的文档站：`GET /projects/:id/pages`（需要 Maintainer 权限，没有权限时不显示）
 *
 * GitLab 的 packument 只保存 npm 精简元数据，没有 description 和 README，这两项由 index.ts 从 tarball 读。
 */

import type { PackageSource, SourcePackage, SourceVersion } from './source.ts'

import { latestVersion } from './source.ts'
import { request, RegistryRequestError } from './http.ts'

export interface GitLabSourceOptions {
  /** 如 `https://gitlab.com/api/v4` */
  apiUrl: string
  /** group 路径或 ID */
  group: string
  token: string
}

/** Packages API 返回的一行（只列用到的字段） */
interface GitLabPackageRow {
  name: string
  version: string
  status: string
  // eslint-disable-next-line @typescript-eslint/naming-convention -- GitLab API 的字段名
  project_id: number
  // eslint-disable-next-line @typescript-eslint/naming-convention -- GitLab API 的字段名
  created_at: string
  // eslint-disable-next-line @typescript-eslint/naming-convention -- GitLab API 的字段名
  _links?: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- GitLab API 的字段名
    web_path?: string
  }
}

/** Pages API 的返回（只列用到的字段） */
interface PagesResponse {
  url?: string
  // eslint-disable-next-line @typescript-eslint/naming-convention -- GitLab API 的字段名
  pages_primary_domain?: string | null
  deployments?: unknown[]
}

/**
 * 从 Pages API 的返回取文档站地址。
 * 没部署过 Pages 的项目也会返回 200 和一个 url，只是 deployments 为空，所以要按 deployments 判断；
 * 设置了主域名时优先用它（可能不带协议）
 */
function pagesUrlFrom(pages: PagesResponse): string | undefined {
  if (!pages.deployments?.length) return undefined
  const url = pages.pages_primary_domain ?? pages.url
  if (!url) return undefined
  return /^https?:\/\//.test(url) ? url : `https://${url}`
}

interface Packument {
  'dist-tags'?: Record<string, string>
  versions?: Record<string, { deprecated?: string; dist?: { tarball?: string } }>
}

/** 列表里要展示的状态；processing（可能还没上传完）、error 等排除在外 */
const VISIBLE_STATUSES = new Set(['default', 'deprecated'])

/** 按包名把版本行分组，新版本在前 */
function groupRows(rows: GitLabPackageRow[]): Map<string, GitLabPackageRow[]> {
  const groups = new Map<string, GitLabPackageRow[]>()
  for (const row of rows) {
    if (!VISIBLE_STATUSES.has(row.status)) continue
    const list = groups.get(row.name) ?? []
    list.push(row)
    groups.set(row.name, list)
  }
  for (const list of groups.values()) {
    list.sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  return groups
}

export function createGitLabSource(options: GitLabSourceOptions): PackageSource {
  const apiUrl = options.apiUrl.replace(/\/+$/, '')
  const webOrigin = new URL(apiUrl).origin
  const group = encodeURIComponent(options.group)
  const npmBase = `${apiUrl}/groups/${group}/-/packages/npm/`
  const privateHeaders = { 'PRIVATE-TOKEN': options.token }
  const bearerHeaders = { Authorization: `Bearer ${options.token}` }
  const json = (response: Response): Promise<unknown> => response.json()
  /** 每个项目只查一次 Pages：同一个项目里的多个包共用结果 */
  const pagesByProject = new Map<number, Promise<string | undefined>>()
  const noPermission = { warned: false }

  async function fetchPagesUrl(projectId: number): Promise<string | undefined> {
    try {
      const { value } = await request(`${apiUrl}/projects/${projectId}/pages`, {
        what: `读取项目 ${projectId} 的 Pages 设置`,
        headers: privateHeaders,
        read: json,
      })
      return pagesUrlFrom(value as PagesResponse)
    } catch (error) {
      // 404：项目没有开启 Pages；401 / 403：token 在这个项目里不是 Maintainer。文档站链接是可选信息，都不让构建失败
      if (!(error instanceof RegistryRequestError) || ![401, 403, 404].includes(error.status ?? 0))
        throw error
      if (error.status !== 404 && !noPermission.warned) {
        noPermission.warned = true
        process.emitWarning(
          '读取 GitLab Pages 需要 token 在项目中有 Maintainer 权限，当前没有权限的项目不会显示文档站链接',
        )
      }
      return undefined
    }
  }

  function pagesUrlOf(projectId: number): Promise<string | undefined> {
    let pending = pagesByProject.get(projectId)
    if (!pending) {
      pending = fetchPagesUrl(projectId)
      pagesByProject.set(projectId, pending)
    }
    return pending
  }

  async function listRows(): Promise<GitLabPackageRow[]> {
    const rows: GitLabPackageRow[] = []
    let page = '1'
    while (page) {
      const url = `${apiUrl}/groups/${group}/packages?package_type=npm&per_page=100&page=${page}`
      const result = await request(url, {
        what: '列出 group 的包',
        headers: privateHeaders,
        read: json,
      })
      rows.push(...(result.value as GitLabPackageRow[]))
      page = result.headers.get('x-next-page') ?? ''
    }
    return rows
  }

  async function toSourcePackage(name: string, rows: GitLabPackageRow[]): Promise<SourcePackage> {
    const { value } = await request(`${npmBase}${name.replace('/', '%2F')}`, {
      what: `读取 ${name} 的元数据`,
      headers: bearerHeaders,
      read: json,
    })
    const packument = value as Packument
    const versions: SourceVersion[] = rows.map((row) => ({
      version: row.version,
      publishedAt: row.created_at,
      deprecated:
        packument.versions?.[row.version]?.deprecated ??
        (row.status === 'deprecated' ? '已废弃' : undefined),
    }))
    // 链到页面上展示的那个版本
    const distributionTags = packument['dist-tags'] ?? {}
    const latest = latestVersion(distributionTags, versions)
    const latestRow = rows.find((row) => row.version === latest)
    const webPath = latestRow?._links?.web_path
    return {
      name,
      distTags: distributionTags,
      versions,
      webUrl: webPath ? `${webOrigin}${webPath}` : undefined,
      pagesUrl: latestRow ? await pagesUrlOf(latestRow.project_id) : undefined,
      fetchTarball: async (version) => {
        const tarball = packument.versions?.[version]?.dist?.tarball
        if (!tarball) throw new Error(`${name}@${version} 的元数据里没有 tarball 地址`)
        const result = await request(tarball, {
          what: `下载 ${name}@${version}`,
          headers: bearerHeaders,
          read: async (response) => new Uint8Array(await response.arrayBuffer()),
        })
        return result.value
      },
    }
  }

  return {
    registryUrl: npmBase,
    authLine: `${npmBase.replace(/^https?:/, '')}:_authToken=\${GITLAB_TOKEN}`,
    list: async () => {
      const groups = groupRows(await listRows())
      return Promise.all([...groups].map(([name, rows]) => toSourcePackage(name, rows)))
    },
  }
}
