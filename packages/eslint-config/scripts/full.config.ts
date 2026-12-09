// 完整规则集（不与 oxlint 分工），供 `pnpm lint:inspect:all` 查看：开关和测试一样全部打开

import { fileURLToPath } from 'node:url'

import { defineConfig } from '../src/index.ts'
import { ALL_FEATURES } from '../test/helpers.ts'

export default defineConfig({
  tsconfigRootDir: fileURLToPath(new URL('..', import.meta.url)),
  ...ALL_FEATURES,
  oxlint: false,
})
