/**
 * 测试用的临时项目：写入文件，用真实的 Vite 解析配置或构建。
 * node_modules 软链到本包的 node_modules，临时项目里能解析到 vite、vitest、jsdom。
 */

import type { InlineConfig, PluginOption, ViteDevServer, ResolvedConfig } from 'vite'

import path from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll } from 'vitest'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { build, createServer, resolveConfig } from 'vite'
import { rmSync, mkdirSync, existsSync, symlinkSync, mkdtempSync, writeFileSync } from 'node:fs'

export const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

// 用例在 Vitest 的进程里直接调用 Vite，测的是 dev / build：去掉这个变量，插件才不会当成「跑测试时只检查、不写文件」。
// 跑测试时的行为由 runVitest 在子进程里测
delete process.env.VITEST

const temporaryDirectories: string[] = []

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true })
  // 约定式路由的插件不读 Vite 的 root，没传 root 时以运行测试的目录（本包）为根目录，把类型文件写进本包的 src/
  if (existsSync(path.join(PKG_ROOT, 'src/route-map.d.ts'))) {
    throw new Error(
      '测试把路由的类型文件写进了本包：删掉 configs/vite-config/src/route-map.d.ts，并给开了 fileRoutes 的用例传临时项目的根目录（fileRoutes: { root }）',
    )
  }
})

/** 默认的项目文件：package.json 带版本号，tsconfig 写了 `@/*` 路径别名 */
const BASE_FILES: Record<string, string> = {
  'package.json': JSON.stringify({ name: 'app', version: '1.2.3', private: true, type: 'module' }),
  'tsconfig.json': JSON.stringify({
    compilerOptions: { paths: { '@/*': ['./src/*'] } },
    include: ['src'],
  }),
  'index.html':
    '<!doctype html><html><body><script type="module" src="/src/main.ts"></script></body></html>\n',
  'src/util.ts': 'export const answer = 42\n',
  'src/main.ts': "import { answer } from '@/util'\n\nconsole.log(answer, __APP_METADATA__)\n",
}

/** 创建临时项目，`files` 覆盖或追加到默认文件上 */
export function createProject(files: Record<string, string> = {}): string {
  const root = mkdtempSync(path.join(tmpdir(), 'vite-config-'))
  temporaryDirectories.push(root)
  symlinkSync(path.join(PKG_ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir')
  const entries = Object.entries({ ...BASE_FILES, ...files })
  for (const [file, content] of entries) {
    const target = path.join(root, file)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  return root
}

function inlineConfig(root: string, plugins: PluginOption[], extra: InlineConfig): InlineConfig {
  return { root, configFile: false, logLevel: 'silent', ...extra, plugins }
}

export function resolveIn(
  root: string,
  plugins: PluginOption[],
  command: 'build' | 'serve' = 'build',
  extra: InlineConfig = {},
): Promise<ResolvedConfig> {
  return resolveConfig(inlineConfig(root, plugins, extra), command)
}

/** 真实构建，产物写到 `<root>/dist`，不压缩，方便断言内容 */
export async function buildIn(
  root: string,
  plugins: PluginOption[],
  extra: InlineConfig = {},
): Promise<void> {
  await build(inlineConfig(root, plugins, { ...extra, build: { minify: false, ...extra.build } }))
}

/** 创建开发服务器（会执行 configureServer 钩子），不开 WebSocket；用完要自己 `close()` */
export function createServerIn(
  root: string,
  plugins: PluginOption[],
  extra: InlineConfig = {},
): Promise<ViteDevServer> {
  return createServer(
    inlineConfig(root, plugins, { ...extra, server: { ws: false, ...extra.server } }),
  )
}

/** 创建开发服务器后立即关闭，不监听端口 */
export async function serveIn(root: string, plugins: PluginOption[]): Promise<void> {
  const server = await createServerIn(root, plugins)
  await server.close()
}

/** 只保留插件名里不属于 Vite 内置的部分，便于快照 */
export async function pluginNames(
  root: string,
  plugins: PluginOption[],
  command: 'build' | 'serve',
): Promise<string[]> {
  const [baseline, resolved] = await Promise.all([
    resolveIn(root, [], command),
    resolveIn(root, plugins, command),
  ])
  const builtIn = new Set(baseline.plugins.map((plugin) => plugin.name))
  return resolved.plugins.map((plugin) => plugin.name).filter((name) => !builtIn.has(name))
}

/** 在临时项目里真实运行 `vitest run` */
export function runVitest(root: string): { status: number | null; output: string } {
  // 去掉外层 vitest 设置的环境变量，避免子进程以为自己在 worker 里
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')),
  )
  // 直接用 Node 运行 vitest 的入口，不经过 node_modules/.bin/vitest：那是 pnpm 生成的小脚本，
  // 里面按相对路径找 .pnpm 目录，从软链过来的 node_modules 启动时相对路径会落到临时目录外面
  const entry = path.join(root, 'node_modules/vitest/vitest.mjs')
  const result = spawnSync(process.execPath, [entry, 'run'], {
    cwd: root,
    env: environment,
    encoding: 'utf8',
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}
