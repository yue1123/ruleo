/**
 * 手写的关系：从 package.json 读不出来的那些（谁生成谁、谁引用谁的规则、检查在哪里跑）。
 * 包之间的 workspace 依赖由 index.ts 从 package.json 生成，不写在这里。
 * note 是完整的一句话，两头的详情里都会显示，所以不要写「它」
 */

import type { EdgeView } from '../components/map/types.ts'

export const EDGES: EdgeView[] = [
  // ---- 创建项目 ----
  {
    from: 'create',
    to: 'cmd-create',
    kind: 'create',
    note: 'pnpm create @ruleo 把参数原样转给 ruleo create。',
  },
  {
    from: 'cmd-create',
    to: 'templates',
    kind: 'create',
    note: 'ruleo create 用 templates 拉取模板、组合出项目文件。',
  },
  {
    from: 'templates',
    to: 'template-repo',
    kind: 'create',
    note: 'templates 用 git 拉取模板仓库，读里面的 templates.json。',
  },
  {
    from: 'cmd-create',
    to: 'project',
    kind: 'create',
    note: 'ruleo create 把组合好的文件写成新项目，再执行 git init。',
  },
  {
    from: 'cmd-generate',
    to: 'templates',
    kind: 'create',
    note: 'ruleo generate 和 ruleo create 用同一份代码拉取模板仓库。',
  },
  {
    from: 'cmd-generate',
    to: 'src',
    kind: 'create',
    note: 'ruleo generate 在 src/ 里新建文件，不改已有的文件。',
  },
  {
    from: 'cmd-templates',
    to: 'template-repo',
    kind: 'create',
    note: 'ruleo templates init 新建一个模板仓库，结构和 create、generate 认的一样。',
  },

  {
    from: 'cmd-upgrade-template',
    to: 'templates',
    kind: 'create',
    note: 'ruleo upgrade-template 用 templates 拉取创建时和现在的两版模板。',
  },
  {
    from: 'cmd-upgrade-template',
    to: 'project',
    kind: 'create',
    note: 'ruleo upgrade-template 把模板的改动合并进已经创建的项目，项目自己加的文件不碰。',
  },
  {
    from: 'cmd-upgrade-template',
    to: 'package-json',
    kind: 'command',
    note: 'ruleo upgrade-template 从 package.json 的 ruleo.template 读出项目是用哪一版模板创建的。',
  },

  // ---- 薄配置引用共享包 ----
  {
    from: 'tsconfig',
    to: 'ts-config',
    kind: 'config',
    note: 'tsconfig.json 用 extends 继承 ts-config 里的一个预设。',
  },
  {
    from: 'eslint',
    to: 'eslint-config',
    kind: 'config',
    note: 'eslint.config.ts 调用 eslint-config 的 defineConfig，按开关打开规则。',
  },
  {
    from: 'stylelint',
    to: 'stylelint-config',
    kind: 'config',
    note: 'stylelint.config.ts 调用 stylelint-config 的 defineConfig。',
  },
  {
    from: 'depcruise',
    to: 'depcruise-config',
    kind: 'config',
    note: '.dependency-cruiser.ts 从 depcruise-config 里选一个框架的预设。',
  },
  {
    from: 'vite',
    to: 'vite-config',
    kind: 'config',
    note: 'vite.config.ts 的 plugins 里加上 vite-config 的 conventions()。',
  },
  {
    from: 'lefthook',
    to: 'lefthook-config',
    kind: 'config',
    note: 'lefthook.yml 用 extends 引用 lefthook-config 的全部规则。',
  },
  {
    from: 'src',
    to: 'frame',
    kind: 'config',
    note: '业务代码里的逐帧动画直接引入 frame。',
  },
  {
    from: 'src',
    to: 'tailwind-utilities',
    kind: 'config',
    note: '用 Tailwind 的项目在 CSS 入口里引入 tailwind-utilities，之后就能写 hit-x-2 这样的类名。',
  },
  {
    from: 'vite',
    to: 'tsconfig',
    kind: 'config',
    note: 'Vite 的路径别名直接读 tsconfig.json 的 paths，不用再写一遍。',
  },
  {
    from: 'eslint-config',
    to: 'frame',
    kind: 'config',
    note: 'eslint-config 默认禁止直接调用 requestAnimationFrame，报错里给出 frame 的写法。',
  },
  {
    from: 'eslint-config',
    to: 'tailwind-utilities',
    kind: 'config',
    note: '打开 eslint-config 的 tailwind 开关以后，tailwind-utilities 的热区类名写错会报错。',
  },
  {
    from: 'depcruise',
    to: 'http',
    kind: 'config',
    note: '写了 httpPackage 选项以后，只有 api/ 能引用 packages/http，请求库只能在 packages/http 里用。',
  },
  {
    from: 'src',
    to: 'http',
    kind: 'config',
    note: 'src/api/ 用 packages/http 发请求，src/ 的其他目录不能直接引用它。',
  },

  // ---- 检查在哪里跑 ----
  {
    from: 'editor',
    to: 'commit',
    kind: 'gate',
    note: '编辑器里没处理的问题，git commit 时再查一遍。',
  },
  {
    from: 'commit',
    to: 'verify',
    kind: 'gate',
    note: 'git commit 只查这次的改动，要读完整个项目的检查留给 pnpm verify。',
  },
  {
    from: 'verify',
    to: 'ci',
    kind: 'gate',
    note: 'CI 跑的就是 pnpm verify，本地通过了，CI 里结果一样。',
  },
  {
    from: 'editor',
    to: 'tsconfig',
    kind: 'gate',
    note: '编辑器按 tsconfig.json 实时提示类型错误。',
  },
  {
    from: 'editor',
    to: 'eslint',
    kind: 'gate',
    note: '编辑器显示 ESLint 和 oxlint 的问题，保存时自动修复。',
  },
  {
    from: 'editor',
    to: 'stylelint',
    kind: 'gate',
    note: '编辑器显示样式检查的问题。',
  },
  {
    from: 'editor',
    to: 'prettier',
    kind: 'gate',
    note: '编辑器保存文件时用 Prettier 格式化。',
  },
  {
    from: 'commit',
    to: 'lefthook',
    kind: 'gate',
    note: 'git commit 触发 lefthook，跑哪些检查由 lefthook.yml 决定。',
  },
  {
    from: 'commit',
    to: 'tsconfig',
    kind: 'gate',
    note: 'git commit 时对这次改动影响到的包做类型检查。',
  },
  {
    from: 'commit',
    to: 'eslint',
    kind: 'gate',
    note: 'git commit 时先跑 oxlint 再跑 ESLint，能自动修的直接修好。',
  },
  {
    from: 'commit',
    to: 'stylelint',
    kind: 'gate',
    note: 'git commit 时检查并修复暂存的样式文件。',
  },
  {
    from: 'commit',
    to: 'prettier',
    kind: 'gate',
    note: 'git commit 时用 Prettier 格式化暂存的文件。',
  },
  {
    from: 'verify',
    to: 'tsconfig',
    kind: 'gate',
    note: 'pnpm verify 跑 typecheck，检查整个项目的类型。',
  },
  {
    from: 'verify',
    to: 'eslint',
    kind: 'gate',
    note: 'pnpm verify 跑 lint，只检查、不修复。',
  },
  {
    from: 'verify',
    to: 'stylelint',
    kind: 'gate',
    note: 'pnpm verify 跑 lint:style，检查全部样式。',
  },
  {
    from: 'verify',
    to: 'depcruise',
    kind: 'gate',
    note: 'pnpm verify 跑 depcheck，检查分层和循环依赖，提交时不查这一项。',
  },
  {
    from: 'verify',
    to: 'knip',
    kind: 'gate',
    note: 'pnpm verify 跑 knip，找没人用的文件、导出和依赖，提交时不查这一项。',
  },
  {
    from: 'verify',
    to: 'x18n',
    kind: 'gate',
    note: 'pnpm verify 跑 i18n，检查界面文案。',
  },
  {
    from: 'verify',
    to: 'vite',
    kind: 'gate',
    note: 'pnpm verify 跑 test，Vitest 的配置写在 vite.config.ts 里。',
  },

  // ---- 命令操作什么 ----
  {
    from: 'cmd-check',
    to: 'verify',
    kind: 'command',
    note: 'ruleo check 跑的就是 pnpm verify 里的那些检查，还能只查改动影响到的包，结果统一成一种格式。',
  },
  {
    from: 'cmd-info',
    to: 'depcruise',
    kind: 'command',
    note: 'ruleo info layers 读 .dependency-cruiser.ts，给出实际生效的分层表。',
  },
  {
    from: 'cmd-info',
    to: 'package-json',
    kind: 'command',
    note: 'ruleo info project 从 package.json 读出每个包的框架和脚本。',
  },
  {
    from: 'cmd-run',
    to: 'package-json',
    kind: 'command',
    note: 'ruleo run 列出 package.json 里的脚本，选一个运行。',
  },
  {
    from: 'cmd-deps',
    to: 'package-json',
    kind: 'command',
    note: 'ruleo deps update 改 package.json 里的版本，再安装。',
  },
  {
    from: 'cmd-deps',
    to: 'pnpm-workspace',
    kind: 'command',
    note: 'ruleo deps catalog 把几个包共用的版本提取到 pnpm-workspace.yaml。',
  },
  {
    from: 'cmd-i18n',
    to: 'x18n',
    kind: 'command',
    note: 'ruleo i18n 运行项目里装的 x18n，读的是 x18n.config.json。',
  },
  {
    from: 'cmd-turbo-discover',
    to: 'package-json',
    kind: 'command',
    note: 'ruleo turbo-discover 扫描每个包 package.json 里的脚本，和 turbo.json 对照。',
  },

  // ---- 团队的 AI 配置 ----
  {
    from: 'cmd-ai',
    to: 'team-repo',
    kind: 'team',
    note: 'ruleo ai pull 拉取团队仓库，ruleo ai push 把改动推成一个新分支。',
  },
  {
    from: 'cmd-ai',
    to: 'ai-tools',
    kind: 'team',
    note: 'ruleo ai 把团队的内容换成每个 AI 工具的格式，写进工具读的位置。',
  },
  {
    from: 'cmd-ai',
    to: 'agents-md',
    kind: 'team',
    note: 'Codex 没有规则目录，ruleo ai 把规则写进 AGENTS.md 里一段有标记的区域，区域外不动。',
  },
]
