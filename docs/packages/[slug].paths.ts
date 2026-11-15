/**
 * 「包」详情页的动态路由：每个包生成一个 /packages/<slug> 页面。
 * README 在这里渲染成 HTML，作为页面参数只进入该包自己的页面数据。
 */

import type { PackageDetail } from '../.vitepress/components/packages/types.ts'

import { loadPackages } from '../.vitepress/packages/index.ts'
import { renderReadme } from '../.vitepress/packages/readme.ts'

export default {
  async paths(): Promise<{ params: { slug: string; pkg: PackageDetail } }[]> {
    const result = await loadPackages()
    if (result.status !== 'ok') return []
    return Promise.all(
      result.packages.map(async ({ readme, repository, ...rest }) => {
        const readmeHtml = readme === undefined ? undefined : await renderReadme(readme, repository)
        return { params: { slug: rest.slug, pkg: { ...rest, readmeHtml } } }
      }),
    )
  },
}
