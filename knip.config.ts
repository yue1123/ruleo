// Knip：找出没人用的文件、导出和依赖。整个仓库在根目录跑一次（按 pnpm-workspace.yaml 识别各包），原因见 docs/design/decisions/knip.md
// 各包用到的工具（Vite、Vitest、VitePress、ESLint、tsdown 等）由 Knip 的插件按依赖自动识别，这里只写它识别不到的。
// 要发布的包，package.json 的 exports / bin 指向的文件就是入口，入口的导出算公开 API，不报未使用。
// 每条忽略都要写原因：不要为了让检查通过而忽略，先确认是不是真的没人用，没人用就删掉。

import type { KnipConfig } from 'knip'

/**
 * VitePress 的 Markdown 页面在 `<script setup>` 里引用组件和数据加载器，只把这部分交给 Knip 分析。
 * 先去掉代码块：文档里的示例代码（如 ```vue 块里的 `<script setup>`）引用的是示例项目的模块；列表项里的代码块有缩进，围栏前允许空白。
 * 只取行首的 `<script>` 块：正文的行内代码里也会提到 `<script setup>`
 */
function markdownScripts(source: string): string {
  const withoutCodeBlocks = source.replaceAll(/^[\t ]*(`{3,}|~{3,})[\s\S]*?^[\t ]*\1/gm, '')
  return [...withoutCodeBlocks.matchAll(/^<script\b[^>]*>([\s\S]*?)^<\/script>/gm)]
    .map((match) => match[1])
    .join('\n')
}

const config: KnipConfig = {
  compilers: {
    md: markdownScripts,
  },
  // 生成的文件（environment.d.ts、i18n-images.ts、route-map.d.ts、src/generated/ 等）目前都有人引用、没有报告，不用忽略；
  // 以后哪个生成文件被报告了，在这里加上它，不要改生成逻辑去迁就检查
  // 有了 md 编译器，所有 .md 都算项目文件；Markdown 只是文档，不按「有没有人用」检查（docs 里的页面另作为入口）
  ignoreFiles: ['**/*.md'],
  // @ruleo/ts-config 的应用预设（目前报出来的是 vue-app.json）在 types 里写了这两个包，由使用方安装；Knip 从 ts-config 所在目录解析，找不到。
  // 只能写在根上：写在 configs/ts-config 或 playground/* 的工作区配置里都不生效（Knip 6.53 实测）。
  // 代价是应用的 tsconfig 里这两个包解析不到时 Knip 也不报，由 typecheck 发现
  ignoreUnresolved: ['vite/client', 'vitest/globals'],
  workspaces: {
    '.': {
      // ruleo（@ruleo/cli）运行时从 cwd 往上找它并加载，Knip 没有 ruleo 的插件
      entry: ['ruleo.config.ts'],
      ignoreDependencies: [
        // lefthook.yml 用 extends 引用 node_modules/@ruleo/lefthook-config/ 下的文件，Knip 的 lefthook 插件不跟踪 extends
        '@ruleo/lefthook-config',
        // 共享 hooks 里的密钥检查（@ruleo/lefthook-config 的 src/scripts/secrets.sh）从仓库根目录调用它
        'secretlint',
      ],
    },
    'playground/*': {
      // @ruleo/vite-config 的 conventions()（testing 选项）默认把它加进 Vitest 的 setupFiles，Knip 读不到插件运行时补的配置
      entry: ['src/test-setup.ts'],
    },
    docs: {
      entry: [
        '**/*.md',
        // VitePress 动态路由：与 [slug].md 同名的 .paths.ts 生成页面列表
        '**/*.paths.ts',
        // VitePress 数据加载器：页面引用的是它生成的 data，default 导出由 VitePress 调用
        '.vitepress/loaders/*.data.ts',
      ],
    },
    // 盲区：package.json 的 exports 里 ./rule-catalog、./rule-examples 指向 test/ 下的文件（只给文档站用，不发布），
    // Knip 把它们当公开 API，这两个文件没人用的导出不会报。不对本包开 includeEntryExports：它会把 src/index.ts 的公开 API 也报出来。
    // 改了这两个文件后，临时加上 includeEntryExports: true 跑一次 pnpm knip，只看这两个文件的报告
    'configs/eslint-config': {
      entry: [
        // 根目录 lint:inspect:all 脚本经 config-inspector --config 引用
        'scripts/full.config.ts',
      ],
      // 故意违规的样例：只给 lint 测试用，不按「有没有人用」检查
      ignore: ['test/fixtures/**'],
      // 只给样例的类型检查用（typecheck 脚本里的 tsc -p test/fixtures/tsconfig.json）
      ignoreDependencies: ['@types/react', 'vue'],
    },
    'configs/lefthook-config': {
      // 关掉 lefthook 插件，结果才不随环境变：它只在 CI 环境变量有值、或从本包目录找得到已装好的 git hook 时
      // 才把 lefthook 算作已使用（普通检出里本地跑报未使用，worktree 和 CI 里不报，Knip 6.53 实测）。
      // 本包的 lefthook.yml 是给使用方的规则，run 里只调用 sh 脚本和 pnpm，关掉插件不会漏掉别的依赖
      lefthook: false,
      ignoreDependencies: [
        // 端到端测试按路径调用它安装 hooks（test/helpers.ts 的 LEFTHOOK_BIN）
        'lefthook',
        // 端到端测试把这些工具链接进临时仓库（test/helpers.ts 的 ALL_TOOLS），由 src/scripts/*.sh 调用
        'prettier',
        'secretlint',
        'stylelint',
        'turbo',
      ],
    },
    'configs/stylelint-config': {
      // 本包代码不直接引用：.scss 的语法由 stylelint-config-recommended-scss 指定，它自己也依赖 postcss-scss。
      // 本包为什么直接依赖它没有记录，删掉前先跑 package.test.ts（打包后真实安装运行）
      ignoreDependencies: ['postcss-scss'],
    },
    'packages/cli': {
      // 端到端测试按包名找到 turbo 的可执行文件（test/helpers.ts 的 workspace），链接进临时仓库真实运行
      ignoreDependencies: ['turbo'],
    },
  },
}

export default config
