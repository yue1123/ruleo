/**
 * 构建时取得全部包的数据：列表页的 data loader 和详情页的 paths.ts 都调用 loadPackages()。
 *
 * 数据源（source.ts）给出包、版本和 tarball；描述、关键词、README 等从最新版本的 tarball 读，
 * 同一个版本的 tarball 不会变，解析结果按 `name@version` 缓存在 node_modules/.cache/ 下。
 */

import { join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

import type { PackageContents } from './tarball.ts'
import type { PackageSource, SourcePackage } from './source.ts'
import type {
  RegistryInfo,
  PackageDetail,
  PackageVersionView,
} from '../components/packages/types.ts'

import { repositoryWebUrl } from './readme.ts'
import { readPackageContents } from './tarball.ts'
import { isCI, DOCS_ROOT, CONFIG_HINT, createSourceFromEnvironment } from './config.ts'
import {
  text,
  hasTypes,
  textList,
  authorName,
  textRecord,
  moduleFormats,
  dependencyGroups,
} from './manifest.ts'

/** 缓存格式变化时改这个版本号，旧缓存自动失效 */
const CACHE_VERSION = 2
const CACHE_DIR = join(DOCS_ROOT, `node_modules/.cache/registry-packages/v${CACHE_VERSION}`)

/** 一个包的全部数据；README 还是 Markdown 原文，由详情页渲染 */
export interface PackageRecord extends Omit<PackageDetail, 'readmeHtml'> {
  readme: string | undefined
  /** package.json 的 repository 字段，渲染 README 时改写相对链接用 */
  repository: unknown
}

export type LoadResult =
  | { status: 'ok'; registry: RegistryInfo; packages: PackageRecord[]; generatedAt: string }
  | { status: 'unconfigured' }

/** 去掉 scope：`@scope/name` → `name` */
export function toSlug(name: string): string {
  return name.replace(/^@[^/]+\//, '')
}

/** `@scope/name` → `@scope`；没有 scope 时为 undefined */
export function toScope(name: string): string | undefined {
  return /^(@[^/]+)\//.exec(name)?.[1]
}

async function readContents(
  sourcePackage: SourcePackage,
  version: string,
): Promise<PackageContents> {
  const file = join(CACHE_DIR, `${encodeURIComponent(sourcePackage.name)}@${version}.json`)
  try {
    return JSON.parse(await readFile(file, 'utf8')) as PackageContents
  } catch {
    // 没有缓存，下载 tarball
  }
  const contents = readPackageContents(
    await sourcePackage.fetchTarball(version),
    `${sourcePackage.name}@${version}`,
  )
  await mkdir(CACHE_DIR, { recursive: true })
  await writeFile(file, JSON.stringify(contents))
  return contents
}

/** 安装一个包要写进 .npmrc 的内容：scoped 包写 `@scope:registry=`，私有 registry 再加 token 行 */
function npmrcFor(name: string, source: PackageSource): string {
  const scope = toScope(name)
  const lines = [
    scope ? `${scope}:registry=${source.registryUrl}` : `registry=${source.registryUrl}`,
  ]
  if (source.authLine) lines.push(source.authLine)
  return lines.join('\n')
}

/** 把数据源给出的一个包和它最新版本的内容合成页面需要的数据 */
export function toRecord(
  sourcePackage: SourcePackage,
  contents: PackageContents,
  version: string,
  source: PackageSource,
): PackageRecord {
  const { manifest } = contents
  const latest = sourcePackage.versions.find((entry) => entry.version === version)
  const tagsByVersion = new Map<string, string[]>()
  for (const [tag, tagged] of Object.entries(sourcePackage.distTags)) {
    tagsByVersion.set(tagged, [...(tagsByVersion.get(tagged) ?? []), tag])
  }
  const versions: PackageVersionView[] = sourcePackage.versions.map((entry) => ({
    version: entry.version,
    publishedAt: entry.publishedAt,
    tags: tagsByVersion.get(entry.version) ?? [],
    deprecated: entry.deprecated,
  }))
  return {
    name: sourcePackage.name,
    slug: toSlug(sourcePackage.name),
    scope: toScope(sourcePackage.name),
    version,
    description: text(manifest.description),
    keywords: textList(manifest.keywords),
    license: text(manifest.license),
    author: authorName(manifest.author),
    publishedAt: latest?.publishedAt ?? '',
    deprecated: latest?.deprecated,
    unpackedSize: contents.unpackedSize,
    homepage: text(manifest.homepage),
    repositoryUrl: repositoryWebUrl(manifest.repository),
    registryWebUrl: sourcePackage.webUrl,
    pagesUrl: sourcePackage.pagesUrl,
    hasTypes: hasTypes(manifest),
    moduleFormats: moduleFormats(manifest),
    fileCount: contents.fileCount,
    dependencies: dependencyGroups(manifest),
    engines: textRecord(manifest.engines),
    versions,
    npmrc: npmrcFor(sourcePackage.name, source),
    readme: contents.readme,
    repository: manifest.repository,
  }
}

/** 取出全部包；按包名排序，去掉 scope 后重名时报错 */
export async function loadFromSource(source: PackageSource): Promise<PackageRecord[]> {
  const packages = await source.list()
  const records = await Promise.all(
    packages
      .filter((sourcePackage) => sourcePackage.versions.length > 0)
      .map(async (sourcePackage) => {
        const tagged = sourcePackage.distTags.latest
        // latest 指向的版本不在可见版本里（如还在处理中）时，退回最新发布的版本
        const version = sourcePackage.versions.some((entry) => entry.version === tagged)
          ? (tagged as string)
          : (sourcePackage.versions[0] as { version: string }).version
        return toRecord(sourcePackage, await readContents(sourcePackage, version), version, source)
      }),
  )
  const bySlug = new Map<string, string>()
  for (const record of records) {
    const other = bySlug.get(record.slug)
    if (other) {
      throw new Error(
        `${other} 和 ${record.name} 去掉 scope 后同名（${record.slug}），详情页路径会冲突`,
      )
    }
    bySlug.set(record.slug, record.name)
  }
  return records.toSorted((a, b) => a.name.localeCompare(b.name))
}

async function load(): Promise<LoadResult> {
  const source = createSourceFromEnvironment()
  if (!source) {
    if (isCI()) throw new Error(`CI 中缺少包数据源的配置：${CONFIG_HINT}`)
    return { status: 'unconfigured' }
  }
  const packages = await loadFromSource(source)
  const scopes = [...new Set(packages.map((record) => record.scope))].filter(
    (scope): scope is string => scope !== undefined,
  )
  return {
    status: 'ok',
    registry: { scopes, registryUrl: source.registryUrl, authLine: source.authLine },
    packages,
    generatedAt: new Date().toISOString(),
  }
}

/**
 * 一次构建内只向 GitLab 请求一次。列表页的 data loader 和详情页的 paths.ts 被 VitePress 分别打包成独立模块，
 * 模块级变量不共享，所以结果挂在 globalThis 上（同一个 Node 进程内共享）。
 * 开发服务器长期运行，结果保留 60 秒后失效，重新加载页面数据时会取到新发布的版本
 */
const MEMO_TTL_MS = 60_000
const MEMO_KEY = Symbol.for('ruleo:docs:packages')

interface Memo {
  result: Promise<LoadResult>
  at: number
}

export function loadPackages(): Promise<LoadResult> {
  const store = globalThis as typeof globalThis & { [MEMO_KEY]?: Memo }
  const memo = store[MEMO_KEY]
  if (memo && Date.now() - memo.at < MEMO_TTL_MS) return memo.result
  const result = load()
  store[MEMO_KEY] = { result, at: Date.now() }
  void forgetOnFailure(result)
  return result
}

/** 失败的结果不缓存，下次调用重新请求 */
async function forgetOnFailure(result: Promise<LoadResult>): Promise<void> {
  try {
    await result
  } catch {
    const store = globalThis as typeof globalThis & { [MEMO_KEY]?: Memo }
    if (store[MEMO_KEY]?.result === result) store[MEMO_KEY] = undefined
  }
}
