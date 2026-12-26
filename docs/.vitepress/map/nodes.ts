/**
 * 地图上的节点：名字、说明、例子和文档链接。文字手写，能从仓库里读到的清单（预设、hooks 规则、依赖）在 index.ts 里补上。
 * 每个节点挂在哪个分支下写在 tree.ts，这里的先后顺序没有影响
 */

import type { NodeView } from '../components/map/types.ts'

export const NODES: NodeView[] = [
  // ---- 创建项目 ----
  {
    id: 'create',
    shape: 'package',
    icon: 'folder-plus',
    label: 'create',
    caption: 'pnpm create @ruleo',
    path: 'packages/create',
    summary:
      '还没有项目、也没装 ruleo 时的入口。它只把参数转给 ruleo create，两种写法的参数、提问和输出都一样。',
    code: { title: '终端', text: 'pnpm create @ruleo my-app -t vue-app --source <模板仓库地址>' },
    links: [
      { text: '快速开始', href: '/guide/getting-started' },
      { text: '创建项目的更多用法', href: '/guide/create/' },
      { text: '共享包发布之前怎么试用', href: '/guide/create/#before-publish' },
    ],
  },
  {
    id: 'templates',
    shape: 'package',
    icon: 'layers',
    label: 'templates',
    caption: '拉取、按层组合模板',
    path: 'packages/templates',
    summary:
      '读模板仓库的库：用 git 拉取，按 templates.json 把几个层叠成一个项目，写入磁盘并记下来源。ruleo create 和 ruleo generate 共用它，你不会直接用到。',
    links: [
      { text: '生成项目时怎么组合', href: '/guide/create/templates#compose' },
      { text: '维护创建项目的代码', href: '/contributing/create' },
    ],
  },
  {
    id: 'template-repo',
    shape: 'external',
    icon: 'git',
    label: '模板仓库',
    caption: '独立的 git 仓库',
    summary:
      '模板的内容放在单独的仓库里，不在 ruleo 仓库里。改完合并到 main 就生效，CLI 不用发新版本。现在有一个模板 vue-app。',
    facts: [
      {
        label: 'vue-app 用到的层',
        items: [
          'base',
          'eslint',
          'stylelint',
          'depcheck',
          'knip',
          'i18n',
          'vitest',
          'msw',
          'http',
          'e2e',
        ],
      },
    ],
    links: [
      { text: '维护模板仓库', href: '/guide/create/templates' },
      { text: '为什么模板放在独立的仓库里', href: '/design/decisions/create' },
    ],
  },

  // ---- 团队的 AI 配置 ----
  {
    id: 'team-repo',
    shape: 'external',
    icon: 'git',
    label: '团队仓库',
    caption: '规则、skill、MCP、hook',
    summary:
      '团队共用的 AI 配置放在一个单独的 git 仓库里，由团队评审。规则只写一份，每个人用什么工具都拿得到。',
    facts: [{ label: '里面放什么', items: ['rules', 'skills', 'mcp', 'hooks', 'roles'] }],
    links: [{ text: '团队仓库的布局', href: '/cli/reference#ai-team' }],
  },
  {
    id: 'ai-tools',
    shape: 'external',
    icon: 'sparkles',
    label: 'AI 工具',
    caption: 'Claude Code、Cursor 等',
    summary:
      'ruleo ai 按每个工具自己的格式写进它读的位置，只写机器上装了的工具，你改过的文件不会被覆盖。',
    facts: [
      {
        label: '支持的工具',
        items: ['Claude Code', 'Cursor', 'GitHub Copilot', 'Codex', 'Antigravity'],
      },
    ],
    links: [{ text: '每个工具写到哪里', href: '/cli/reference#ai-targets' }],
  },

  // ---- ruleo ----
  {
    id: 'cli',
    shape: 'package',
    label: 'ruleo',
    caption: '@ruleo/cli',
    path: 'packages/cli',
    summary:
      'ruleo 是 @ruleo/cli 提供的命令，可以装在项目里，也可以全局安装。内置命令和团队自己的命令都是插件，每个命令都能输出 JSON。',
    code: {
      title: '终端',
      text: 'pnpm ruleo check --changed\npnpm ruleo info layers\npnpm ruleo --help',
    },
    links: [
      { text: '概览和命令一览', href: '/cli/' },
      { text: '安装、卸载和更新', href: '/cli/install' },
      { text: '写一个插件', href: '/cli/plugins' },
    ],
  },
  {
    id: 'cmd-create',
    shape: 'command',
    label: 'create',
    caption: '创建项目',
    summary: '从模板仓库创建项目，lint、检查、Git hooks 和测试都已经配好。',
    code: { title: '终端', text: 'ruleo create my-app --template vue-app --source <模板仓库地址>' },
    links: [
      { text: '创建项目', href: '/guide/create/' },
      { text: '参数和报错', href: '/reference/create' },
    ],
  },
  {
    id: 'cmd-upgrade-template',
    shape: 'command',
    label: 'upgrade-template',
    caption: '跟上新的模板',
    summary:
      '模板仓库有了更新时，把改动合并进已经创建的项目：拿创建时的模板、新的模板和现在的文件三方合并，两边改了同一处的报出来。只改文件，不安装、不提交。',
    code: {
      title: '终端',
      text: 'pnpm ruleo upgrade-template --patch\npnpm ruleo upgrade-template',
    },
    links: [
      { text: '跟上新的模板', href: '/guide/create/#upgrade' },
      { text: '合并的规则', href: '/reference/create#upgrade' },
    ],
  },
  {
    id: 'cmd-generate',
    shape: 'command',
    label: 'generate',
    caption: '生成页面、组件',
    aliases: ['g'],
    summary:
      '按模板仓库里的生成器新建有固定写法的代码。只新建文件，有一个冲突就一个都不写。模板仓库里有页面、组件、接口、hook、store 的生成器，都带测试。',
    code: { title: '终端', text: 'pnpm ruleo generate list\npnpm ruleo generate new page Foo' },
    links: [{ text: '用生成器写代码', href: '/cli/usage#generate' }],
  },
  {
    id: 'cmd-templates',
    shape: 'command',
    label: 'templates',
    caption: '新建模板仓库',
    summary:
      '新建一个自己的模板仓库，带 Vue、React 的项目模板和页面、组件、hook 三个生成器，建好就能给 create 和 generate 用。',
    code: { title: '终端', text: 'ruleo templates init my-templates' },
    links: [
      { text: '新建自己的模板仓库', href: '/guide/create/templates#init' },
      { text: '参数和输出', href: '/cli/reference#templates' },
    ],
  },
  {
    id: 'cmd-check',
    shape: 'command',
    label: 'check',
    caption: '一次跑完所有检查',
    summary:
      '跑的是各包自己的检查脚本，结果统一成一种格式，能输出 JSON。加 --changed 只查这次改动影响到的包。',
    facts: [
      {
        label: '子命令',
        items: ['typecheck', 'lint', 'lint:style', 'depcheck', 'knip', 'test', 'i18n', 'turbo'],
      },
    ],
    code: { title: '终端', text: 'pnpm ruleo check --changed\npnpm ruleo check lint test' },
    links: [
      { text: '怎么用', href: '/cli/usage#check' },
      { text: '往 check 里加一项检查', href: '/cli/plugins#check' },
    ],
  },
  {
    id: 'cmd-info',
    shape: 'command',
    label: 'info',
    caption: '看结构和分层',
    summary:
      '描述项目：仓库形态、每个包的框架和脚本、分层表。只描述、不检查，动手之前用它确认代码该放哪。',
    facts: [{ label: '子命令', items: ['project', 'layers'] }],
    code: { title: '终端', text: 'pnpm ruleo info layers' },
    links: [{ text: '看项目的结构', href: '/cli/usage#info' }],
  },
  {
    id: 'cmd-run',
    shape: 'command',
    label: 'run',
    caption: '找脚本并运行',
    aliases: ['r'],
    summary: '列出各包的脚本，搜索、选一个运行；也可以直接写包和脚本，在哪个目录都能用。',
    code: { title: '终端', text: 'pnpm ruleo run\npnpm ruleo run cli test' },
    links: [{ text: '运行某个包的脚本', href: '/cli/usage#run' }],
  },
  {
    id: 'cmd-ai',
    shape: 'command',
    label: 'ai',
    caption: '同步团队的 AI 配置',
    summary:
      '把团队仓库里的规则、skill、MCP 服务和 hook 写进你用的 AI 工具，也能把改动推回团队。会自动执行命令的内容要你看过、同意以后才写。',
    code: { title: '终端', text: 'pnpm ruleo ai init <团队仓库>\npnpm ruleo ai pull' },
    links: [
      { text: '同步团队的 AI 配置', href: '/cli/usage#ai' },
      { text: '看过再同意', href: '/cli/usage#ai-hook' },
    ],
  },
  {
    id: 'cmd-deps',
    shape: 'command',
    label: 'deps',
    caption: '升级依赖',
    summary:
      '列出可以升级的依赖，不能升的写明原因；升级；把几个包共用的依赖提取到 pnpm 的 catalog。',
    facts: [{ label: '子命令', items: ['list', 'update', 'catalog'] }],
    code: { title: '终端', text: 'pnpm ruleo deps' },
    links: [{ text: '升级依赖', href: '/cli/usage#deps' }],
  },
  {
    id: 'cmd-i18n',
    shape: 'command',
    label: 'i18n',
    caption: '管理界面文案',
    summary: '把参数原样转给项目里装的 x18n：查 key、改名、补齐、翻译。',
    links: [{ text: '命令参考：i18n', href: '/cli/reference#i18n' }],
  },
  {
    id: 'cmd-turbo-discover',
    shape: 'command',
    label: 'turbo-discover',
    caption: '检查 turbo 配置',
    aliases: ['td'],
    summary:
      '给 monorepo 用：扫描所有包的脚本，报告哪些该放进 turbo、哪些配错了。只给建议，不替你生成 turbo.json。',
    code: { title: '终端', text: 'pnpm ruleo turbo-discover\npnpm ruleo turbo-discover --patch' },
    links: [{ text: 'Monorepo：turbo-discover', href: '/guide/turbo' }],
  },
  {
    id: 'cmd-self-update',
    shape: 'command',
    label: 'self-update',
    caption: '更新 ruleo',
    aliases: ['up'],
    summary: '更新 ruleo 自己。用 pnpm 全局安装的直接更新，别的安装方式给出对应的命令。',
    links: [{ text: '更新', href: '/cli/install#update' }],
  },
  {
    id: 'cmd-changelog',
    shape: 'command',
    label: 'changelog',
    caption: '看更新日志',
    summary: '看 ruleo 每个版本改了什么，不联网。',
    links: [{ text: '命令参考：changelog', href: '/cli/reference#changelog' }],
  },
  {
    id: 'cmd-completion',
    shape: 'command',
    label: 'completion',
    caption: '装命令补全',
    summary: '给 zsh、bash、fish 装上补全，之后按 Tab 补命令、子命令和参数。',
    links: [{ text: '命令补全', href: '/cli/install#completion' }],
  },
  {
    id: 'cmd-bug',
    shape: 'command',
    label: 'bug',
    caption: '反馈 ruleo 的错',
    aliases: ['issue'],
    summary: 'ruleo 自己出错时，把最近的报错整理成 issue：复制内容，打开预填好的新建页面。',
    links: [{ text: '命令参考：bug', href: '/cli/reference#bug' }],
  },

  // ---- 业务项目 ----
  {
    id: 'project',
    shape: 'package',
    label: '业务项目',
    caption: '代码、薄配置和检查的关卡',
    summary:
      '用模板创建的项目，或者接入了共享包的已有项目。每个工具的配置只有几行，规则都在共享包里；要调整时在自己这份配置里覆盖。',
    links: [
      { text: '认识生成的项目', href: '/guide/project' },
      { text: '接入已有项目', href: '/guide/existing-project' },
      { text: '调整规则', href: '/guide/customize' },
    ],
  },
  {
    id: 'editor',
    shape: 'gate',
    label: '编辑器',
    caption: '当前文件，实时',
    summary:
      '写代码时就显示问题，保存时自动修复、格式化。生成的项目带了 .vscode/，按提示装上推荐的扩展就配好了。',
    facts: [{ label: '显示什么', items: ['lint', '样式检查', '类型检查'] }],
    links: [{ text: '编辑器设置', href: '/guide/editor' }],
  },
  {
    id: 'commit',
    shape: 'gate',
    label: 'git commit',
    caption: '暂存的文件，几秒',
    summary:
      '提交时只查这次暂存的文件，能自动修的修好后直接进入这次提交，修不了的拦下并写明怎么改。',
    links: [
      { text: 'Git hooks：日常使用', href: '/guide/git-hooks/daily-use' },
      { text: '工作原理', href: '/design/git-hooks/how-it-works' },
    ],
  },
  {
    id: 'verify',
    shape: 'gate',
    label: 'pnpm verify',
    caption: '整个项目，改完代码跑一次',
    summary:
      '完整检查。分层、没人用的代码和测试要读完整个项目，提交时不查，由它兜底。只检查，不改文件。',
    facts: [
      {
        label: '生成的项目里依次跑',
        items: ['typecheck', 'lint', 'lint:style', 'depcheck', 'knip', 'i18n', 'test', 'test:e2e'],
      },
    ],
    code: { title: '终端', text: 'pnpm verify' },
    links: [
      { text: '改完代码跑什么', href: '/guide/workflow#after-change' },
      { text: '碰到报错怎么办', href: '/guide/workflow#errors' },
    ],
  },
  {
    id: 'ci',
    shape: 'gate',
    label: 'CI',
    caption: '合并前的最后一道',
    summary:
      '合并之前在流水线里再跑一遍 pnpm verify。模板不带 CI 配置，要你在自己的流水线里加上这一步。',
    links: [{ text: '每道关卡跑什么', href: '/guide/workflow#matrix' }],
  },
  {
    id: 'package-json',
    shape: 'file',
    icon: 'npm',
    label: 'package.json',
    caption: '脚本和依赖',
    summary:
      '脚本名是约定好的：verify、ruleo check 和提交时的类型检查都按名字调用。用模板创建的项目还在 ruleo.template 里记下自己从哪来。',
    links: [
      { text: '脚本一览', href: '/guide/project#scripts' },
      { text: '项目记下了自己从哪来', href: '/guide/create/#provenance' },
    ],
  },
  {
    id: 'pnpm-workspace',
    shape: 'file',
    icon: 'pnpm',
    label: 'pnpm-workspace.yaml',
    caption: '依赖的安全设置',
    summary:
      '除了声明本地包，还管依赖的安全：只装发布满一天的版本，带安装脚本的新依赖要你同意，Node 版本不对时直接失败。',
    links: [
      { text: 'pnpm 设置', href: '/guide/project#pnpm' },
      { text: '为什么要等一天', href: '/design/decisions/supply-chain' },
    ],
  },
  {
    id: 'x18n',
    shape: 'file',
    icon: 'language',
    label: 'x18n.config.json',
    caption: '界面文案',
    summary:
      '界面上的文字写成 key，文案放在 src/locales/。x18n 报出不存在的 key、没人用的 key 和对不上的占位符。',
    code: { title: '终端', text: 'pnpm i18n' },
    links: [{ text: '界面文案', href: '/guide/project#i18n' }],
  },
  {
    id: 'prettier',
    shape: 'file',
    icon: 'prettier',
    label: '.prettierrc',
    caption: '格式化',
    summary: '格式全部交给 Prettier，lint 和样式检查里不含格式类规则。提交和保存时自动格式化。',
    links: [{ text: 'Prettier 和编辑器', href: '/guide/project#editor' }],
  },
  {
    id: 'knip',
    shape: 'file',
    icon: 'knip',
    label: 'knip.config.ts',
    caption: '没人用的代码',
    summary:
      '用 Knip 找出没人引用的文件、导出和依赖。没有做成共享包，配置里只写 Knip 自己识别不到的。',
    code: { title: '终端', text: 'pnpm knip' },
    links: [
      { text: '未使用代码', href: '/guide/project#knip' },
      { text: '为什么用 Knip', href: '/design/decisions/knip' },
    ],
  },
  {
    id: 'agents-md',
    shape: 'file',
    icon: 'robot',
    label: 'AGENTS.md',
    caption: '给 agent 的说明',
    summary:
      '写给在项目里干活的 AI agent：常用命令、代码放哪一层、检查没过时怎么办。CLAUDE.md 里只有一行，引用它。',
    links: [
      { text: '给 AI agent 的说明', href: '/guide/project#agents' },
      { text: '与 AI agent 协作', href: '/guide/git-hooks/ai-agents' },
    ],
  },
  {
    id: 'http',
    shape: 'file',
    icon: 'folder',
    label: 'packages/http',
    caption: '请求层，项目自己的包',
    summary:
      '基于 ky 的请求层 @local/http，源码就在项目里，可以改。它只放机制：超时、统一的错误、token、401、解包。',
    links: [
      { text: '请求层', href: '/guide/project#http' },
      { text: '为什么做成本地包', href: '/design/decisions/http-layer' },
    ],
  },
  {
    id: 'tsconfig',
    shape: 'file',
    icon: 'typescript',
    label: 'tsconfig.json',
    caption: 'TypeScript',
    summary: '继承一个预设，自己只写路径别名和包含哪些文件。@/ 别名只在这里写一次，Vite 也读它。',
    code: {
      title: 'tsconfig.json',
      text: '{\n  "extends": "@ruleo/ts-config/vue-app.json",\n  "compilerOptions": {\n    "paths": { "@/*": ["./src/*"] },\n    "types": ["vite/client", "vitest/globals", "@ruleo/vite-config/client"]\n  },\n  "include": ["src", "src/**/*.vue"]\n}',
    },
    links: [{ text: 'TypeScript 配置', href: '/guide/typescript' }],
  },
  {
    id: 'eslint',
    shape: 'file',
    icon: 'eslint',
    label: 'eslint.config.ts',
    caption: 'ESLint 和 oxlint',
    summary:
      '按框架打开开关，项目自己的规则写在后面，会覆盖前面的。旁边还有一份 .oxlintrc.json：oxlint 很快，先跑一批常见规则。',
    code: {
      title: 'eslint.config.ts',
      text: "import { defineConfig } from '@ruleo/eslint-config'\n\nexport default defineConfig({\n  tsconfigRootDir: import.meta.dirname,\n  vue: true,\n})",
    },
    links: [
      { text: 'ESLint', href: '/guide/eslint/' },
      { text: '处理报错', href: '/guide/eslint/fixing' },
      { text: '定制规则', href: '/guide/eslint/customize' },
    ],
  },
  {
    id: 'stylelint',
    shape: 'file',
    icon: 'stylelint',
    label: 'stylelint.config.ts',
    caption: '样式检查',
    summary: '不传参数就是全部默认规则。没有框架开关，每类文件按扩展名套用对应的规则。',
    code: {
      title: 'stylelint.config.ts',
      text: "import { defineConfig } from '@ruleo/stylelint-config'\n\nexport default defineConfig()",
    },
    links: [
      { text: 'Stylelint', href: '/guide/stylelint/' },
      { text: '处理报错', href: '/guide/stylelint/fixing' },
    ],
  },
  {
    id: 'depcruise',
    shape: 'file',
    icon: 'dependencies',
    label: '.dependency-cruiser.ts',
    caption: '分层和依赖方向',
    summary: '选一个框架的预设，就有了分层规则。规则可以按名字关闭、调级别或加例外。',
    code: {
      title: '.dependency-cruiser.ts',
      text: "import { defineConfig } from '@ruleo/depcruise-config'\n\nexport default defineConfig({ framework: 'vue' })",
    },
    links: [
      { text: '依赖检查', href: '/guide/depcheck/' },
      { text: '处理报错', href: '/guide/depcheck/fixing' },
    ],
  },
  {
    id: 'vite',
    shape: 'file',
    icon: 'vite',
    label: 'vite.config.ts',
    caption: '构建和测试',
    summary: '仍然是 Vite 原生的写法，只多一个 conventions() 插件。测试配置也写在这里。',
    code: {
      title: 'vite.config.ts',
      text: "/// <reference types=\"vitest/config\" />\nimport { defineConfig } from 'vite'\nimport vue from '@vitejs/plugin-vue'\n\nimport { conventions } from '@ruleo/vite-config'\n\nexport default defineConfig({\n  plugins: [vue(), conventions()],\n})",
    },
    links: [
      { text: 'Vite', href: '/guide/vite/' },
      { text: '处理报错', href: '/guide/vite/fixing' },
    ],
  },
  {
    id: 'lefthook',
    shape: 'file',
    icon: 'lefthook',
    label: 'lefthook.yml',
    caption: 'Git hooks',
    summary: '用 extends 引用共享规则，项目自己的 hook 也写在这里。不要的规则按名字关闭。',
    code: {
      title: 'lefthook.yml',
      text: 'extends:\n  - node_modules/@ruleo/lefthook-config/lefthook.yml',
    },
    links: [
      { text: 'Git hooks', href: '/guide/git-hooks/' },
      { text: '配置与定制', href: '/guide/git-hooks/configuration' },
    ],
  },
  {
    id: 'src',
    shape: 'file',
    icon: 'folder-code',
    label: 'src/',
    caption: '业务代码，按层组织',
    summary:
      '代码按层放，依赖只能从上往下；组件不能直接调用 api/，要经过逻辑层或 store。越界的引用会被依赖检查拦下，报错里写明该挪到哪一层。',
    facts: [
      {
        label: 'Vue 的分层，从上到下',
        items: ['router', 'pages', 'components', 'composables', 'stores', 'api', 'types / utils'],
      },
      {
        label: 'React 的分层，从上到下',
        items: ['router', 'pages', 'components', 'hooks', 'api / stores', 'types / utils'],
      },
    ],
    links: [
      { text: '业务代码放在哪', href: '/guide/project#src' },
      { text: 'Vue 的分层表', href: '/reference/depcheck/vue#layers' },
      { text: 'React 的分层表', href: '/reference/depcheck/react#layers' },
    ],
  },

  // ---- 共享包 ----
  {
    id: 'ts-config',
    shape: 'package',
    icon: 'typescript',
    label: 'ts-config',
    caption: '严格的 tsconfig 预设',
    path: 'configs/ts-config',
    summary: '现成的 tsconfig 预设，严格选项都开好了，按 Vue、React、Node 和应用、库分开。',
    links: [
      { text: 'tsconfig 预设', href: '/reference/typescript' },
      { text: '架构决策', href: '/design/decisions/typescript' },
    ],
  },
  {
    id: 'eslint-config',
    shape: 'package',
    icon: 'eslint',
    label: 'eslint-config',
    caption: '全部 lint 规则',
    path: 'configs/eslint-config',
    summary:
      '所有 lint 规则都在这里，ESLint 和 oxlint 各跑一部分，同一条规则只由一个工具执行。按需要打开 Vue、React、Tailwind、TanStack Query 的规则。',
    facts: [{ label: '开关', items: ['vue', 'react', 'tailwind', 'tanstackQuery'] }],
    links: [
      { text: 'Lint 规则和正反例', href: '/reference/eslint/rules' },
      { text: '规则集的构成', href: '/reference/eslint/ruleset' },
      { text: '与 oxlint 分工', href: '/guide/eslint/oxlint' },
    ],
  },
  {
    id: 'stylelint-config',
    shape: 'package',
    icon: 'stylelint',
    label: 'stylelint-config',
    caption: '样式规则',
    path: 'configs/stylelint-config',
    summary: '继承 Stylelint 官方的推荐规则，加上属性顺序和减弱动态效果，查 CSS、SCSS 和 Vue。',
    links: [
      { text: '规则集的构成', href: '/reference/stylelint/ruleset' },
      { text: '减弱动态效果', href: '/reference/stylelint/reduced-motion' },
    ],
  },
  {
    id: 'depcruise-config',
    shape: 'package',
    icon: 'dependencies',
    label: 'depcruise-config',
    caption: '分层规则',
    path: 'configs/depcruise-config',
    summary:
      '管文件之间谁能引用谁：分层方向、循环依赖、依赖卫生，以及各框架特有的约束。每条报错都写明代码该挪到哪。',
    facts: [{ label: '预设', items: ['vue', 'react'] }],
    links: [
      { text: 'Vue 预设', href: '/reference/depcheck/vue' },
      { text: 'React 预设', href: '/reference/depcheck/react' },
      { text: '通用规则', href: '/reference/depcheck/common' },
    ],
  },
  {
    id: 'vite-config',
    shape: 'package',
    icon: 'vite',
    label: 'vite-config',
    caption: '构建约定和测试默认值',
    path: 'configs/vite-config',
    summary:
      '一个 Vite 插件 conventions()。只补缺省值，你写了的原生字段一律生效；违反约定直接报错。',
    facts: [
      {
        label: '默认开启',
        items: ['paths', 'env', 'metadata', 'i18nImages', 'chunkReload', 'testing'],
      },
      { label: '按需开启', items: ['legacy', 'compression', 'analyze', 'fileRoutes'] },
    ],
    links: [
      { text: 'conventions() 选项', href: '/reference/vite/conventions' },
      { text: '架构决策', href: '/design/decisions/vite-config' },
    ],
  },
  {
    id: 'lefthook-config',
    shape: 'package',
    icon: 'lefthook',
    label: 'lefthook-config',
    caption: '提交时的检查',
    path: 'configs/lefthook-config',
    summary:
      '一条规则一个文件，按顺序执行，前面失败就停下。agent 改了 lint 配置这类关键文件时会被拦下，等人确认。',
    links: [
      { text: 'Git hooks 规则', href: '/reference/git-hooks/rules' },
      { text: '关键配置要人确认', href: '/guide/git-hooks/ai-agents#risky-paths' },
    ],
  },
  {
    id: 'frame',
    shape: 'package',
    icon: 'animation',
    label: 'frame',
    caption: '逐帧执行',
    path: 'packages/frame',
    summary:
      '逐帧动画的调度器，会打包进产物。所有组件共用一个循环，每帧先读 DOM、再计算、最后写 DOM，接口和 Motion 的 frame 一致。',
    code: { title: '业务代码', text: "import { frame, cancelFrame } from '@ruleo/frame'" },
    links: [
      { text: '@ruleo/frame', href: '/reference/frame' },
      { text: '图解：一帧里的事件循环', href: '/design/frame/event-loop' },
    ],
  },
  {
    id: 'tailwind-utilities',
    shape: 'package',
    icon: 'tailwind',
    label: 'tailwind-utilities',
    caption: '扩大点击热区',
    path: 'packages/tailwind-utilities',
    summary:
      'Tailwind v4 的工具类，纯 CSS。现在提供热区 hit-x-*、hit-y-*：不改变外观，把按钮的可点范围放大。生成的项目没有带，按需安装。',
    code: {
      title: 'src/style.css',
      text: "@import 'tailwindcss';\n@import '@ruleo/tailwind-utilities';",
    },
    links: [
      { text: 'Tailwind 工具类', href: '/guide/tailwind' },
      { text: '热区', href: '/reference/tailwind/hit-area' },
    ],
  },

  // ---- 中心 ----
  {
    id: 'repo-root',
    shape: 'package',
    label: 'ruleo',
    caption: '前端项目共用的基建',
    path: '.',
    summary:
      '前端项目共用的一套基建：创建项目、命令行、每个工具的规则都在这一个仓库里。它是 pnpm workspace 加 Turborepo 的 monorepo，共享包在仓库里不构建，改了一个包，引用它的地方下次检查就用上。',
    links: [
      { text: '在仓库里开发', href: '/contributing/' },
      { text: '新增一个共享包', href: '/contributing/new-package' },
      { text: '为什么用 monorepo', href: '/design/decisions/monorepo' },
    ],
  },
]
