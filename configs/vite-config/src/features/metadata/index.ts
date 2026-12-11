/**
 * 注入全局常量 `__APP_METADATA__`：版本号、构建时间、git commit（`read.ts`）。
 * 排查线上问题时先确认「现在跑的是哪个版本」。类型在包根目录的 `client.d.ts`。
 */

import type { Plugin } from 'vite'

import { readMetadata } from './read.ts'
import { projectRoot, missingDefaults } from '../../shared/defaults.ts'

export type { AppMetadata } from './read.ts'

export const METADATA_GLOBAL = '__APP_METADATA__'

export function metadataPlugin(): Plugin {
  return {
    name: 'ruleo:metadata',
    config(config) {
      // 先看用户有没有写，写了就不必跑 git
      if (config.define?.[METADATA_GLOBAL] !== undefined) return
      const metadata = JSON.stringify(readMetadata(projectRoot(config)))
      return missingDefaults(config, { define: { [METADATA_GLOBAL]: metadata } })
    },
  }
}
