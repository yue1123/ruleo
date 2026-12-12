import type { Plugin } from '../../api/plugin.ts'

import { cliError } from '../errors.ts'

/** 本版 CLI 支持的插件 API 版本 */
const API_VERSION = 1

export function checkApiVersion(plugin: Plugin): void {
  if (plugin.apiVersion === API_VERSION) return
  throw cliError(
    'PLUGIN_API_VERSION',
    `插件「${plugin.name}」按插件 API ${String(plugin.apiVersion)} 编写，本版 @ruleo/cli 只支持 ${String(API_VERSION)}：把插件升级到适用于插件 API ${String(API_VERSION)} 的版本。`,
  )
}
