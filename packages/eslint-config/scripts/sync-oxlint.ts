/**
 * 从 ESLint 配置生成仓库根目录的 .oxlintrc.json。
 * 修改 src/ 下任何规则后都要运行：pnpm lint:sync
 * 由 Node 原生类型擦除直接执行（Node ≥ 22.18 / 24），无需构建
 */
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { OXLINT_CONFIG_PATH, readOxlintConfig, readOxlintEnabledRules } from '../src/index.ts'

const pkgRoot = fileURLToPath(new URL('..', import.meta.url))
// 包的 bin 名是 "@oxlint/migrate"，pnpm 不会为它生成 .bin 链接，直接用 node 执行入口
const migrateBin = path.join(pkgRoot, 'node_modules/@oxlint/migrate/dist/bin/oxlint-migrate.mjs')
// 显式使用本包的 prettier：直接 `node scripts/sync-oxlint.ts` 运行时，PATH 里没有 node_modules/.bin
const prettierBin = path.join(pkgRoot, 'node_modules/.bin/prettier')

// oxlint-migrate 会把路径拼接到 cwd 上，所以这里传相对路径
execFileSync(
  process.execPath,
  [
    migrateBin,
    'scripts/oxlint-source.config.ts',
    '--output-file',
    path.relative(pkgRoot, OXLINT_CONFIG_PATH),
    '--js-plugins=false',
    '--details',
  ],
  { cwd: pkgRoot, stdio: 'inherit' },
)
execFileSync(prettierBin, ['--write', OXLINT_CONFIG_PATH], { cwd: pkgRoot, stdio: 'inherit' })
// @oxlint/migrate 覆盖前会把旧文件改名为 .oxlintrc.json.bak；配置随时可以重新生成，不需要保留
rmSync(`${OXLINT_CONFIG_PATH}.bak`, { force: true })

// 防护：oxlint 不支持 extglob（如 `?([cm])ts`），用了会让 overrides 静默失效
const generated = readOxlintConfig()
const extglob = /[?*+@!]\(/
const bad = (generated?.overrides ?? []).flatMap((o) => o.files).filter((f) => extglob.test(f))
if (bad.length > 0) {
  throw new Error(
    `.oxlintrc.json 的 overrides 中含有 oxlint 不支持的 extglob：\n  ${bad.join('\n  ')}\n` +
      '请在 src/globs.ts 中改用花括号写法，例如 **/*.{ts,mts,cts}',
  )
}
console.log(
  `\n✔ oxlint 接管 ${readOxlintEnabledRules().length} 条规则，ESLint 中的同名规则会自动关闭`,
)
