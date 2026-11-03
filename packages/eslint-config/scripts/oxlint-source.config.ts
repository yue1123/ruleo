// 供 @oxlint/migrate 读取的完整规则集（不含 oxlint 分工），用来生成 .oxlintrc.json
import { defineConfig } from '../src/index.ts'

export default defineConfig({ react: true, vue: true, oxlint: false })
