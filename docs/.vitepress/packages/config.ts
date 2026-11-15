/**
 * 从环境变量读取包数据源的配置。
 *
 * 本地把变量写在 docs/.env.local（已被 .gitignore 忽略），CI 中配置为 masked 变量：
 * - GITLAB_API_URL：如 `https://gitlab.com/api/v4`；不配时用 GitLab CI 自带的 CI_API_V4_URL
 * - GITLAB_PACKAGES_GROUP：group 路径或 ID，包含子 group
 * - GITLAB_PACKAGES_TOKEN：权限至少 read_api 的 token
 */

import { loadEnv } from 'vitepress'
import { fileURLToPath } from 'node:url'

import type { PackageSource } from './source.ts'

import { createGitLabSource } from './gitlab.ts'

/** docs/ 目录 */
export const DOCS_ROOT = fileURLToPath(new URL('../..', import.meta.url))

export const CONFIG_HINT =
  '在 docs/.env.local 中设置 GITLAB_API_URL、GITLAB_PACKAGES_GROUP、GITLAB_PACKAGES_TOKEN'

/** 读取配置并创建数据源；没有配置时返回 undefined */
export function createSourceFromEnvironment(): PackageSource | undefined {
  // 进程环境变量优先于 .env 文件
  const environment = { ...loadEnv('', DOCS_ROOT, ''), ...process.env }
  const apiUrl = environment.GITLAB_API_URL || environment.CI_API_V4_URL
  const group = environment.GITLAB_PACKAGES_GROUP
  const token = environment.GITLAB_PACKAGES_TOKEN
  if (!apiUrl || !group || !token) return undefined
  return createGitLabSource({ apiUrl, group, token })
}

/** 是否在 CI 中：CI 里缺少配置要让构建失败，避免发布一个空列表 */
export function isCI(): boolean {
  return Boolean(process.env.CI)
}
