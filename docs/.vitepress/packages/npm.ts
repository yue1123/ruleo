/**
 * npmjs.com 数据源：每个包读一次 packument（`GET /<包名>`），里面有全部版本、发布时间、dist-tags 和 tarball 地址。
 * 公开的包不用 token。还没有发布过的包返回 404，跳过。
 */

import type { PackageSource, SourcePackage, SourceVersion } from './source.ts'

import { request, RegistryRequestError } from './http.ts'

const REGISTRY = 'https://registry.npmjs.org'

/** 只列用到的字段 */
interface Packument {
  'dist-tags'?: Record<string, string>
  versions?: Record<string, { deprecated?: string; dist?: { tarball?: string } }>
  /** 版本 → 发布时间，另有 created、modified 两项 */
  time?: Record<string, string>
}

async function readPackument(name: string): Promise<Packument | undefined> {
  try {
    const { value } = await request(`${REGISTRY}/${name.replace('/', '%2F')}`, {
      what: `读取 ${name} 的元数据`,
      read: (response): Promise<unknown> => response.json(),
    })
    return value as Packument
  } catch (error) {
    if (error instanceof RegistryRequestError && error.status === 404) return undefined
    throw error
  }
}

function toSourcePackage(name: string, packument: Packument): SourcePackage {
  const versions: SourceVersion[] = Object.entries(packument.versions ?? {})
    .map(([version, { deprecated }]) => ({
      version,
      publishedAt: packument.time?.[version] ?? '',
      deprecated,
    }))
    .toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt))
  return {
    name,
    distTags: packument['dist-tags'] ?? {},
    versions,
    webUrl: `https://www.npmjs.com/package/${name}`,
    fetchTarball: async (version) => {
      const tarball = packument.versions?.[version]?.dist?.tarball
      if (!tarball) throw new Error(`${name}@${version} 的元数据里没有 tarball 地址`)
      const { value } = await request(tarball, {
        what: `下载 ${name}@${version}`,
        read: async (response) => new Uint8Array(await response.arrayBuffer()),
      })
      return value
    },
  }
}

export function createNpmSource(names: string[]): PackageSource {
  return {
    list: async () => {
      const packages = await Promise.all(
        names.map(async (name) => {
          const packument = await readPackument(name)
          return packument && toSourcePackage(name, packument)
        }),
      )
      return packages.filter((entry) => entry !== undefined)
    },
  }
}
