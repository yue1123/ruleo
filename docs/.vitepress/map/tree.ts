/**
 * 思维导图的骨架：从中心 ruleo 长出哪些分支，每个节点挂在哪。
 * 分支按这里的顺序从上到下排，左右两边的数量尽量接近，图才不会偏到一边
 */

import type { ProjectId, BranchColor } from '../components/map/types.ts'

interface GroupSpec {
  id: string
  label: string
  caption: string
  /** nodes.ts 里的 id */
  nodes: string[]
}

/** 一组完整的项目，每个下面是它的文件树 */
interface ProjectGroupSpec {
  id: string
  label: string
  caption: string
  /** projects.ts 里的 id */
  projects: ProjectId[]
}

/** 直接挂一个节点（写 id），或者先分一组 */
export type BranchChild = string | GroupSpec | ProjectGroupSpec

interface BranchSpec {
  id: string
  label: string
  caption: string
  side: 'left' | 'right'
  color: BranchColor
  /** 分支本身也是一个节点（ruleo、业务项目）时写它的 id，点开能看详情 */
  node?: string
  children: BranchChild[]
}

/** 四道关卡，按先后顺序 */
export const GATE_NODES = ['editor', 'commit', 'verify', 'ci']

/** 全部配置预设。完整项目两边的列也用这一份，新增时改这里就行 */
export const PRESET_NODES = [
  'ts-config',
  'eslint-config',
  'stylelint-config',
  'depcruise-config',
  'vite-config',
  'lefthook-config',
]

export const TREE: { node: string; branches: BranchSpec[] } = {
  node: 'repo-root',
  branches: [
    {
      id: 'branch-create',
      label: '创建项目',
      caption: '从模板生成一个配好的项目',
      side: 'right',
      color: 'green',
      children: ['create', 'templates', 'template-repo'],
    },
    {
      id: 'branch-project',
      label: '业务项目',
      caption: '代码、薄配置和检查的关卡',
      side: 'right',
      color: 'blue',
      node: 'project',
      children: [
        // 放在最前面：上面是模板仓库，下面是关卡，文件的线连过去都不远
        {
          id: 'group-examples',
          label: '示例',
          caption: '一个 Vue，一个 React，文件都在',
          projects: ['vue', 'react'],
        },
        {
          id: 'group-gates',
          label: '检查的关卡',
          caption: '从写代码到合并，一共四道',
          nodes: GATE_NODES,
        },
        {
          id: 'group-thin',
          label: '薄配置',
          caption: '只写几行，规则在共享包里',
          nodes: ['tsconfig', 'eslint', 'stylelint', 'depcruise', 'vite', 'lefthook'],
        },
        {
          id: 'group-own',
          label: '项目自己的配置',
          caption: '脚本、依赖、格式、文案',
          nodes: ['package-json', 'pnpm-workspace', 'prettier', 'knip', 'x18n'],
        },
        {
          id: 'group-code',
          label: '代码和说明',
          caption: '分层、请求层、给 agent 的说明',
          nodes: ['src', 'http', 'agents-md'],
        },
      ],
    },
    {
      id: 'branch-cli',
      label: '命令行 ruleo',
      caption: '常用的事收进一个命令',
      side: 'left',
      color: 'purple',
      node: 'cli',
      children: [
        {
          id: 'group-coding',
          label: '写代码时',
          caption: '检查、看结构、跑脚本',
          nodes: ['cmd-check', 'cmd-info', 'cmd-run', 'cmd-generate', 'cmd-i18n'],
        },
        {
          id: 'group-managing',
          label: '管理项目',
          caption: '新建、升级、同步 AI 配置',
          nodes: [
            'cmd-create',
            'cmd-upgrade-template',
            'cmd-templates',
            'cmd-deps',
            'cmd-ai',
            'cmd-turbo-discover',
          ],
        },
        {
          id: 'group-self',
          label: 'ruleo 自己',
          caption: '更新、补全、反馈问题',
          nodes: ['cmd-self-update', 'cmd-changelog', 'cmd-completion', 'cmd-bug'],
        },
      ],
    },
    {
      id: 'branch-team',
      label: '团队的 AI 配置',
      caption: '一份规则，发给每个 AI 工具',
      side: 'left',
      color: 'pink',
      children: ['team-repo', 'ai-tools'],
    },
    {
      id: 'branch-shared',
      label: '共享包',
      caption: '升级版本就拿到规则的更新',
      side: 'left',
      color: 'cyan',
      children: [
        {
          id: 'group-presets',
          label: '配置预设',
          caption: '规则、默认值、报错文字',
          nodes: PRESET_NODES,
        },
        {
          id: 'group-runtime',
          label: '业务代码里用的',
          caption: '逐帧动画、点击热区',
          nodes: ['frame', 'tailwind-utilities'],
        },
      ],
    },
  ],
}
