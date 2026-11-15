/**
 * 构建时数据：「包」列表页的全部包（只含摘要，README 只进各自的详情页）。
 * 数据来源和配置见 .vitepress/packages/。
 */

import { defineLoader } from 'vitepress'

import type { PackagesData } from '../components/packages/types.ts'

import { loadPackages } from '../packages/index.ts'

declare const data: PackagesData
export { data }

export default defineLoader({
  async load(): Promise<PackagesData> {
    const result = await loadPackages()
    if (result.status === 'unconfigured') return result
    return {
      status: 'ok',
      registry: result.registry,
      generatedAt: result.generatedAt,
      packages: result.packages.map((record) => ({
        name: record.name,
        slug: record.slug,
        scope: record.scope,
        version: record.version,
        description: record.description,
        keywords: record.keywords,
        license: record.license,
        author: record.author,
        publishedAt: record.publishedAt,
        deprecated: record.deprecated,
        unpackedSize: record.unpackedSize,
      })),
    }
  },
})
