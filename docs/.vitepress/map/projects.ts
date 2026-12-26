/**
 * 两个完整的项目，思维导图里的「示例」和单独的「完整项目」视图都用它们：中间的文件树，和左右两边跟它有关系的东西。
 * my-vue-app 照 vue-app 模板实际生成的文件写，要和 docs/guide/project.md 的目录树一致（index.ts 核对）；
 * 还没有 React 模板，my-react-app 是按 docs/guide/existing-project.md 接入全部共享包以后的样子
 */

import type { EdgeView, NodeView, ProjectId, BranchColor } from '../components/map/types.ts'

import { GATE_NODES, PRESET_NODES } from './tree.ts'

/** 目录写 children；写了 node 的能点开看详情，没写的算它所在的目录 */
export interface FileSpec {
  name: string
  node?: string
  children?: FileSpec[]
}

interface ColumnSpec {
  label: string
  side: 'left' | 'right'
  color: BranchColor
  /** nodes.ts 里的 id */
  nodes: string[]
}

export interface ProjectSpec {
  id: ProjectId
  description: string
  files: FileSpec
  columns: ColumnSpec[]
  /** 这个项目里和通用说明不一样的地方 */
  overrides: Record<string, Partial<NodeView>>
  edges: EdgeView[]
}

const names = (...files: string[]): FileSpec[] => files.map((name) => ({ name }))

const PRESETS: ColumnSpec = {
  label: '规则来自共享包',
  side: 'left',
  color: 'cyan',
  nodes: PRESET_NODES,
}

const GATES: ColumnSpec = {
  label: '谁会检查它',
  side: 'right',
  color: 'blue',
  nodes: GATE_NODES,
}

const VUE: ProjectSpec = {
  id: 'vue',
  description:
    '用 vue-app 模板创建出来的就是这些文件。左边是文件从哪来、规则在哪，右边是谁会检查它、哪些命令用到它。点一个文件，看它的全部关系。',
  files: {
    name: 'my-vue-app',
    node: 'project',
    children: [
      {
        name: 'src',
        node: 'src',
        children: [
          { name: 'api', node: 'src-api', children: names('greeting.ts', 'http.ts') },
          {
            name: 'composables',
            node: 'src-composables',
            children: names('useGreeting.ts'),
          },
          {
            name: 'locales',
            node: 'src-locales',
            children: names('__tests__/', 'lang/', 'index.ts'),
          },
          {
            name: 'mocks',
            node: 'src-mocks',
            children: names('browser.ts', 'handlers.ts', 'server.ts'),
          },
          { name: 'pages', node: 'src-pages', children: names('__tests__/', 'index.vue') },
          { name: 'router', node: 'src-router', children: names('index.ts') },
          { name: 'types', node: 'src-types', children: names('greeting.ts') },
          { name: 'App.vue', node: 'src-app' },
          { name: 'environment.d.ts', node: 'src-environment' },
          { name: 'main.ts', node: 'src-main' },
          { name: 'route-map.d.ts', node: 'src-route-map' },
          { name: 'style.css', node: 'src-style' },
          { name: 'test-setup.ts', node: 'src-test-setup' },
        ],
      },
      {
        name: 'packages/http',
        node: 'http',
        children: names(
          'src/',
          'test/',
          'eslint.config.ts',
          'package.json',
          'tsconfig.json',
          'tsconfig.node.json',
        ),
      },
      { name: 'e2e', node: 'e2e', children: names('smoke.test.ts') },
      {
        name: 'docs',
        node: 'docs',
        children: names(
          'checks.md',
          'dependencies.md',
          'http.md',
          'i18n.md',
          'pages.md',
          'styling.md',
          'testing.md',
        ),
      },
      { name: '.vscode', node: 'vscode', children: names('extensions.json', 'settings.json') },
      { name: '.dependency-cruiser.ts', node: 'depcruise' },
      { name: '.env', node: 'env' },
      { name: '.env.development', node: 'env-development' },
      { name: '.gitignore', node: 'gitignore' },
      { name: '.nvmrc', node: 'nvmrc' },
      { name: '.oxlintrc.json', node: 'oxlintrc' },
      { name: '.prettierignore', node: 'prettierignore' },
      { name: '.prettierrc', node: 'prettier' },
      { name: 'AGENTS.md', node: 'agents-md' },
      { name: 'CLAUDE.md', node: 'claude-md' },
      { name: 'eslint.config.ts', node: 'eslint' },
      { name: 'index.html', node: 'index-html' },
      { name: 'knip.config.ts', node: 'knip' },
      { name: 'lefthook.yml', node: 'lefthook' },
      { name: 'package.json', node: 'package-json' },
      { name: 'playwright.config.ts', node: 'playwright' },
      { name: 'pnpm-workspace.yaml', node: 'pnpm-workspace' },
      { name: 'ruleo.config.ts', node: 'ruleo-config' },
      { name: 'stylelint.config.ts', node: 'stylelint' },
      { name: 'tsconfig.json', node: 'tsconfig' },
      { name: 'tsconfig.app.json', node: 'tsconfig-app' },
      { name: 'tsconfig.node.json', node: 'tsconfig-node' },
      { name: 'turbo.json', node: 'turbo-json' },
      { name: 'vite.config.ts', node: 'vite' },
      { name: 'x18n.config.json', node: 'x18n' },
    ],
  },
  columns: [
    {
      label: '项目从哪来',
      side: 'left',
      color: 'green',
      nodes: ['cmd-create', 'template-repo'],
    },
    { ...PRESETS, nodes: [...PRESETS.nodes, 'frame', 'tailwind-utilities'] },
    GATES,
    {
      label: '哪些命令用到它',
      side: 'right',
      color: 'purple',
      nodes: [
        'cmd-check',
        'cmd-info',
        'cmd-run',
        'cmd-deps',
        'cmd-i18n',
        'cmd-ai',
        'cmd-generate',
        'cmd-upgrade-template',
      ],
    },
  ],
  overrides: {
    project: {
      label: 'my-vue-app',
      caption: '用 vue-app 模板创建',
      summary:
        '用 pnpm create @ruleo 选 vue-app 模板得到的项目，除了业务代码就是一组很薄的配置。鼠标放到文件上，看它和哪些部分有关系；点一下看说明。',
    },
    src: {
      facts: [
        {
          label: '分层，从上到下',
          items: ['router', 'pages', 'components', 'composables', 'stores', 'api', 'types / utils'],
        },
      ],
      summary:
        '代码按层放，依赖只能从上往下，越界的引用会被依赖检查拦下。刚生成时只有起始页用得到的几个目录，components/、stores/、utils/ 这些用到时再建。',
      links: [
        { text: '业务代码放在哪', href: '/guide/project#src' },
        { text: '分层表', href: '/reference/depcheck/vue#layers' },
      ],
    },
    'src-test-setup': {
      summary:
        '给测试加上 DOM 断言，让测试里能上传文件，加载中文文案，并用 src/mocks/ 模拟接口。测试里没写 mock 的请求直接失败。',
    },
    eslint: {
      code: {
        title: 'eslint.config.ts',
        text: "import { defineConfig } from '@ruleo/eslint-config'\n\nexport default defineConfig({\n  tsconfigRootDir: import.meta.dirname,\n  vue: true,\n  tailwind: { entryPoint: 'src/style.css' },\n  tanstackQuery: true,\n})",
      },
    },
    depcruise: {
      code: {
        title: '.dependency-cruiser.ts',
        text: "import { defineConfig } from '@ruleo/depcruise-config'\n\nexport default defineConfig({\n  framework: 'vue',\n  tsConfig: 'tsconfig.app.json',\n  httpPackage: 'packages/http',\n})",
      },
    },
    vite: {
      code: {
        title: 'vite.config.ts',
        text: "/// <reference types=\"vitest/config\" />\nimport { msw } from 'msw/vite'\nimport { defineConfig } from 'vite'\nimport vue from '@vitejs/plugin-vue'\nimport tailwindcss from '@tailwindcss/vite'\n\nimport { conventions } from '@ruleo/vite-config'\n\nexport default defineConfig({\n  define: {\n    __VUE_I18N_FULL_INSTALL__: false,\n    __VUE_I18N_LEGACY_API__: false,\n    __INTLIFY_PROD_DEVTOOLS__: false,\n  },\n  plugins: [\n    vue(),\n    tailwindcss(),\n    conventions({ fileRoutes: true }),\n    { ...msw({ mode: 'worker-only' }), apply: 'serve' },\n  ],\n})",
      },
    },
  },
  edges: [
    {
      from: 'project',
      to: 'template-repo',
      kind: 'create',
      note: '项目里的文件都来自模板仓库的 vue-app 模板，创建以后就归项目自己改。',
    },
    {
      from: 'cmd-upgrade-template',
      to: 'ruleo-config',
      kind: 'command',
      note: 'ruleo upgrade-template 从 ruleo.config.ts 的 template 读出项目是用哪一版模板创建的。',
    },
    {
      from: 'cmd-generate',
      to: 'ruleo-config',
      kind: 'command',
      note: 'ruleo generate 从 ruleo.config.ts 的 template 找到模板仓库。',
    },
    {
      from: 'vite',
      to: 'src-route-map',
      kind: 'code',
      note: 'vite.config.ts 里的 conventions({ fileRoutes: true }) 生成 src/route-map.d.ts。',
    },
    {
      from: 'src-route-map',
      to: 'src-pages',
      kind: 'code',
      note: 'src/route-map.d.ts 里的路由名和参数来自 src/pages/ 的目录结构。',
    },
    {
      from: 'src-router',
      to: 'src-pages',
      kind: 'code',
      note: 'src/router/ 用的路由表按 src/pages/ 自动生成。',
    },
    {
      from: 'src-pages',
      to: 'src-locales',
      kind: 'code',
      note: '页面上的文字写成 key，文案在 src/locales/lang/ 里。',
    },
    {
      from: 'src-api',
      to: 'http',
      kind: 'code',
      note: 'src/api/http.ts 用 packages/http 的 createHttp 创建本项目的请求实例。',
    },
    {
      from: 'index-html',
      to: 'src-main',
      kind: 'code',
      note: 'index.html 引入 src/main.ts。',
    },
    {
      from: 'src-main',
      to: 'src-app',
      kind: 'code',
      note: 'src/main.ts 挂载根组件 src/App.vue。',
    },
    {
      from: 'src-main',
      to: 'src-router',
      kind: 'code',
      note: 'src/main.ts 安装 src/router/ 里的路由。',
    },
    {
      from: 'src-main',
      to: 'src-locales',
      kind: 'code',
      note: 'src/main.ts 安装 src/locales/ 里的 vue-i18n 实例，先下载中文文案再挂载。',
    },
    {
      from: 'src-main',
      to: 'src-api',
      kind: 'code',
      note: 'src/main.ts 的查询重试用请求层的 shouldRetry，由 src/api/http.ts 导出。',
    },
    {
      from: 'src-pages',
      to: 'src-composables',
      kind: 'code',
      note: '起始页的「Hello World」按钮调用 useGreeting.ts，点了才请求，显示接口返回的内容。',
    },
    {
      from: 'src-composables',
      to: 'src-api',
      kind: 'code',
      note: 'src/composables/ 用 TanStack Query 封装 src/api/ 里的请求函数。',
    },
    {
      from: 'src-main',
      to: 'src-style',
      kind: 'code',
      note: 'src/main.ts 的第一行引入 src/style.css。',
    },
    {
      from: 'tailwind-utilities',
      to: 'src-style',
      kind: 'config',
      note: 'src/style.css 引入 @ruleo/tailwind-utilities，才能用 hit-* 类名。',
    },
    {
      from: 'eslint',
      to: 'src-style',
      kind: 'code',
      note: 'eslint.config.ts 按 src/style.css 检查 Tailwind 的类名。',
    },
    {
      from: 'tsconfig',
      to: 'tsconfig-app',
      kind: 'code',
      note: 'tsconfig.json 用 references 指向 tsconfig.app.json 和 tsconfig.node.json，编辑器靠它找到每个文件归哪份管。',
    },
    {
      from: 'verify',
      to: 'playwright',
      kind: 'gate',
      note: 'pnpm verify 最后跑 test:e2e，用真实浏览器打开每个页面。',
    },
    {
      from: 'verify',
      to: 'turbo-json',
      kind: 'gate',
      note: 'pnpm verify 由 turbo 按 turbo.json 调度，没变的检查用上次的结果。',
    },
    {
      from: 'playwright',
      to: 'e2e',
      kind: 'code',
      note: 'playwright.config.ts 写明测试放在 e2e/。',
    },
    {
      from: 'src-main',
      to: 'src-mocks',
      kind: 'code',
      note: 'src/main.ts 在开发环境启动 src/mocks/ 里的接口 mock。',
    },
    {
      from: 'src-main',
      to: 'env-development',
      kind: 'code',
      note: 'src/main.ts 按 .env.development 的 VITE_ENABLE_MOCK 决定开不开 mock。',
    },
    {
      from: 'src-environment',
      to: 'env-development',
      kind: 'code',
      note: 'src/environment.d.ts 也读 .env.development 里的变量。',
    },
    {
      from: 'src-test-setup',
      to: 'src-mocks',
      kind: 'code',
      note: 'src/test-setup.ts 在测试期间启动 src/mocks/server.ts。',
    },
    {
      from: 'x18n',
      to: 'src-locales',
      kind: 'code',
      note: 'x18n.config.json 写明文案在 src/locales/lang/，以中文为准。',
    },
    {
      from: 'pnpm-workspace',
      to: 'http',
      kind: 'code',
      note: 'pnpm-workspace.yaml 把 packages/ 下的目录声明成本地包。',
    },
    {
      from: 'editor',
      to: 'vscode',
      kind: 'gate',
      note: 'VS Code 读 .vscode/ 里的设置和推荐的扩展。',
    },
    {
      from: 'claude-md',
      to: 'agents-md',
      kind: 'code',
      note: 'CLAUDE.md 里只有一行，引用 AGENTS.md。',
    },
    {
      from: 'agents-md',
      to: 'docs',
      kind: 'code',
      note: 'AGENTS.md 里有一张索引，指向 docs/ 里对应的那篇。',
    },
  ],
}

const REACT_LAYERS = { text: '每一层能引用谁', href: '/reference/depcheck/react#layers' }

const REACT: ProjectSpec = {
  id: 'react',
  description:
    '现在还没有 React 模板。这是一个 Vite + React 项目按文档接入全部共享包以后的样子，src/ 里的目录按 React 的分层来建。点一个文件，看它的全部关系。',
  files: {
    name: 'my-react-app',
    node: 'project',
    children: [
      {
        name: 'src',
        node: 'src',
        children: [
          { name: 'api', node: 'src-api' },
          { name: 'components', node: 'src-components' },
          { name: 'hooks', node: 'src-hooks' },
          { name: 'pages', node: 'src-pages' },
          { name: 'router', node: 'src-router' },
          { name: 'stores', node: 'src-stores' },
          { name: 'types', node: 'src-types' },
          { name: 'utils', node: 'src-utils' },
          { name: 'App.tsx', node: 'src-app' },
          { name: 'environment.d.ts', node: 'src-environment' },
          { name: 'main.tsx', node: 'src-main' },
          { name: 'test-setup.ts', node: 'src-test-setup' },
        ],
      },
      { name: '.dependency-cruiser.ts', node: 'depcruise' },
      { name: '.env', node: 'env' },
      { name: '.oxlintrc.json', node: 'oxlintrc' },
      { name: '.prettierrc', node: 'prettier' },
      { name: 'eslint.config.ts', node: 'eslint' },
      { name: 'index.html', node: 'index-html' },
      { name: 'knip.config.ts', node: 'knip' },
      { name: 'lefthook.yml', node: 'lefthook' },
      { name: 'package.json', node: 'package-json' },
      { name: 'stylelint.config.ts', node: 'stylelint' },
      { name: 'tsconfig.json', node: 'tsconfig' },
      { name: 'tsconfig.node.json', node: 'tsconfig-node' },
      { name: 'vite.config.ts', node: 'vite' },
    ],
  },
  columns: [
    PRESETS,
    GATES,
    {
      label: '哪些命令用到它',
      side: 'right',
      color: 'purple',
      nodes: ['cmd-check', 'cmd-info', 'cmd-run', 'cmd-deps'],
    },
  ],
  overrides: {
    project: {
      label: 'my-react-app',
      caption: '手动接入，还没有模板',
      summary:
        '现在还没有 React 模板，要在自己的 Vite + React 项目里接入：装依赖、写薄配置、加脚本。这里画的是全部接完以后的样子，也可以只接其中几个。鼠标放到文件上，看它和哪些部分有关系。',
      links: [
        { text: '接入已有项目', href: '/guide/existing-project' },
        { text: '调整规则', href: '/guide/customize' },
      ],
    },
    src: {
      facts: [
        {
          label: '分层，从上到下',
          items: ['router', 'pages', 'components', 'hooks', 'api / stores', 'types / utils'],
        },
      ],
      summary:
        '代码按层放，依赖只能从上往下；组件不能直接调用 api/，要经过 hooks/。越界的引用会被依赖检查拦下。',
      links: [{ text: '分层表', href: '/reference/depcheck/react#layers' }],
    },
    'src-router': {
      caption: '路由表',
      summary: 'React Router 的路由表。它在最上层，可以引用下面所有层。',
      links: [REACT_LAYERS],
    },
    'src-pages': {
      caption: '页面',
      summary: '页面组合组件和 hooks，不同的页面之间不能互相引用。',
      links: [
        REACT_LAYERS,
        {
          text: '页面之间不能互相引用',
          href: '/reference/depcheck/react#pages-not-to-other-pages',
        },
      ],
    },
    'src-api': {
      summary: '请求函数，把后端的数据转换成业务用的类型。请求库只能在这一层用。',
      links: [REACT_LAYERS],
    },
    'src-app': { icon: 'react', label: 'src/App.tsx', summary: '根组件，放路由。' },
    'src-main': {
      icon: 'react',
      label: 'src/main.tsx',
      summary: '把根组件挂载到页面上。',
      links: [],
    },
    editor: {
      summary: '写代码时就显示问题，保存时自动修复、格式化。装哪些扩展、怎么设置，见编辑器那一页。',
    },
    verify: {
      facts: [
        { label: '依次跑', items: ['typecheck', 'lint', 'lint:style', 'depcheck', 'knip', 'test'] },
      ],
    },
    ci: {
      summary: '合并之前在流水线里再跑一遍 pnpm verify，要你在自己的流水线里加上这一步。',
    },
    tsconfig: {
      code: {
        title: 'tsconfig.json',
        text: '{\n  "extends": "@ruleo/ts-config/react-app.json",\n  "compilerOptions": {\n    "paths": { "@/*": ["./src/*"] },\n    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]\n  },\n  "include": ["src"]\n}',
      },
    },
    eslint: {
      code: {
        title: 'eslint.config.ts',
        text: "import { defineConfig } from '@ruleo/eslint-config'\n\nexport default defineConfig({\n  tsconfigRootDir: import.meta.dirname,\n  react: true,\n})",
      },
    },
    depcruise: {
      code: {
        title: '.dependency-cruiser.ts',
        text: "import { defineConfig } from '@ruleo/depcruise-config'\n\nexport default defineConfig({ framework: 'react' })",
      },
    },
    vite: {
      code: {
        title: 'vite.config.ts',
        text: "/// <reference types=\"vitest/config\" />\nimport { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\n\nimport { conventions } from '@ruleo/vite-config'\n\nexport default defineConfig({\n  plugins: [react(), conventions()],\n})",
      },
    },
    knip: {
      links: [
        { text: '接入 Knip', href: '/guide/existing-project#knip' },
        { text: '为什么用 Knip', href: '/design/decisions/knip' },
      ],
    },
    prettier: { links: [{ text: '接入 Git hooks', href: '/guide/existing-project#git-hooks' }] },
    'package-json': {
      summary: '脚本名是约定好的：verify、ruleo check 和提交时的类型检查都按名字调用。',
      links: [{ text: '要加哪些脚本', href: '/guide/existing-project#scripts' }],
    },
  },
  edges: [
    {
      from: 'index-html',
      to: 'src-main',
      kind: 'code',
      note: 'index.html 引入 src/main.tsx。',
    },
    {
      from: 'src-main',
      to: 'src-app',
      kind: 'code',
      note: 'src/main.tsx 挂载根组件 src/App.tsx。',
    },
    {
      from: 'src-app',
      to: 'src-router',
      kind: 'code',
      note: 'src/App.tsx 渲染 src/router/ 里的路由。',
    },
    {
      from: 'src-router',
      to: 'src-pages',
      kind: 'code',
      note: 'src/router/ 的路由表引用 src/pages/ 里的页面。',
    },
    {
      from: 'src-pages',
      to: 'src-components',
      kind: 'code',
      note: 'src/pages/ 里的页面用 src/components/ 的组件拼出来。',
    },
    {
      from: 'src-pages',
      to: 'src-hooks',
      kind: 'code',
      note: 'src/pages/ 里的页面用 src/hooks/ 取数据。',
    },
    {
      from: 'src-components',
      to: 'src-hooks',
      kind: 'code',
      note: 'src/components/ 要用业务逻辑时经过 src/hooks/，不能直接调用 src/api/。',
    },
    {
      from: 'src-hooks',
      to: 'src-api',
      kind: 'code',
      note: 'src/hooks/ 用 TanStack Query 封装 src/api/ 里的请求。',
    },
    {
      from: 'src-hooks',
      to: 'src-stores',
      kind: 'code',
      note: 'src/hooks/ 可以读写 src/stores/ 里的界面状态。',
    },
    {
      from: 'src-api',
      to: 'src-types',
      kind: 'code',
      note: 'src/api/ 把后端的数据转换成 src/types/ 里的类型。',
    },
    {
      from: 'src-api',
      to: 'src-utils',
      kind: 'code',
      note: 'src/api/ 可以用 src/utils/ 里的纯函数。',
    },
    {
      from: 'src-stores',
      to: 'src-types',
      kind: 'code',
      note: 'src/stores/ 可以用 src/types/ 里的类型。',
    },
    {
      from: 'src-utils',
      to: 'src-types',
      kind: 'code',
      note: 'src/utils/ 只能引用 src/types/。',
    },
  ],
}

export const PROJECTS: ProjectSpec[] = [VUE, REACT]
