// 完整规则集（不与 oxlint 分工），供 `pnpm lint:inspect:all` 查看
import { fileURLToPath } from 'node:url'

import { defineConfig } from '../src/index.ts'

export default defineConfig({
  tsconfigRootDir: fileURLToPath(new URL('..', import.meta.url)),
  react: true,
  vue: true,
  tailwind: { entryPoint: 'test/fixtures/tailwind.css' },
  oxlint: false,
})
