/** 地图的几种看法（每个视图在分支上叠加一类关系）和「跟着走一遍」的路线 */

import type { TourView, MapViewOption } from '../components/map/types.ts'

export const VIEWS: MapViewOption[] = [
  {
    id: 'all',
    label: '全景',
    description: '从中间的 ruleo 往两边看，每个分支是它提供的一类东西。点圆圈里的数字展开。',
  },
  {
    id: 'create',
    label: '怎么创建',
    description: '一个新项目从模板仓库到你电脑上，经过哪几步。',
    kinds: ['create'],
  },
  {
    id: 'config',
    label: '规则从哪来',
    description: '项目里每份薄配置，规则都在对应的共享包里。',
    kinds: ['config'],
  },
  {
    id: 'gates',
    label: '检查在哪跑',
    description: '四道关卡，前面的快，后面的查得全。',
    kinds: ['gate'],
  },
  {
    id: 'commands',
    label: '命令管什么',
    description: 'ruleo 的每个命令读什么、改什么。没有连线的命令只管 ruleo 自己。',
    kinds: ['command', 'create', 'team'],
  },
  {
    id: 'project',
    label: '完整项目',
    description: '一个完整的项目：每个文件从哪来、谁会检查它、哪些命令用到它。',
    kinds: ['config', 'create'],
    isProject: true,
  },
]

export const TOURS: TourView[] = [
  {
    id: 'new-project',
    title: '新建一个项目',
    description: '从一条命令到第一次提交',
    steps: [
      {
        node: 'create',
        text: '在终端里运行 pnpm create @ruleo，写上目录和模板。装了 ruleo 的话，ruleo create 是同一条命令。',
        code: 'pnpm create @ruleo my-app -t vue-app --source <模板仓库地址>',
      },
      {
        node: 'cmd-create',
        text: 'ruleo create 先检查目录名和目标目录，没问题才往下走，不会拉完模板才告诉你目录不能用。',
      },
      { node: 'templates', text: 'templates 按模板用到的层，把文件一层层叠成一个完整的项目。' },
      { node: 'template-repo', text: '模板的内容每次都从模板仓库现拉，所以拿到的总是最新的。' },
      {
        node: 'project',
        text: '项目写好了：业务代码只有一个起始页，每个工具一份薄配置。安装依赖，启动。',
        code: 'cd my-app\npnpm install\npnpm dev',
      },
      { node: 'verify', text: '跑一遍完整检查，确认装好的东西都能用。', code: 'pnpm verify' },
      {
        node: 'commit',
        text: 'Git hooks 在 pnpm install 时已经装上，第一次提交就会检查。',
        code: "git add -A\ngit commit -m 'feat: 初始化项目'",
      },
    ],
  },
  {
    id: 'daily',
    title: '改一段代码，直到合并',
    description: '四道关卡各拦下什么',
    steps: [
      {
        node: 'src',
        text: '先想好代码放哪一层。拿不准时运行 ruleo info layers，它给出每层放什么、能引用谁。',
        code: 'pnpm ruleo info layers',
      },
      { node: 'editor', text: '写的时候，类型、lint 和样式的问题实时显示，保存时自动修复。' },
      {
        node: 'commit',
        text: '提交时只看暂存的文件，几秒就完。没用到的 import、属性顺序这类问题直接修好，any 这类修不了的会拦下。',
      },
      { node: 'lefthook-config', text: '跑哪些检查、按什么顺序，都写在 lefthook-config 里。' },
      {
        node: 'verify',
        text: '组件直接调了接口、多了没人用的导出，这些要看整个项目才知道，由完整检查报出来。',
        code: 'pnpm verify',
      },
      { node: 'ci', text: '合并前在流水线里再跑同一条命令，本地漏跑的检查会在这里报出来。' },
    ],
  },
  {
    id: 'upgrade',
    title: '拿到规则的更新',
    description: '规则改了，项目怎么跟上',
    steps: [
      { node: 'eslint-config', text: '规则、默认值和报错文字都在共享包里改，然后发布新版本。' },
      {
        node: 'cmd-deps',
        text: '在项目里看有哪些包可以升级，再升级。升不了的会写明原因。',
        code: 'pnpm ruleo deps\npnpm ruleo deps update @ruleo/eslint-config',
      },
      { node: 'eslint', text: '项目里的薄配置不用动。你自己写的规则排在后面，照样优先。' },
      {
        node: 'verify',
        text: '跑一次完整检查，看新规则报出了什么。能自动修的先修掉。',
        code: 'pnpm lint:fix\npnpm verify',
      },
    ],
  },
  {
    id: 'existing',
    title: '给已有项目接入',
    description: '想要哪几个就接哪几个',
    steps: [
      {
        node: 'project',
        text: '各个共享包之间没有强制依赖，可以只接其中几个。三件事：装依赖、写薄配置、加脚本。',
      },
      { node: 'tsconfig', text: '先换 tsconfig，继承对应框架的预设，自己只留路径别名。' },
      { node: 'eslint', text: '接着是 lint，eslint.config.ts 和 .oxlintrc.json 两个文件都要有。' },
      {
        node: 'depcruise',
        text: '老项目的依赖检查往往一时改不完，可以先把现有问题记成已知违规，只拦新增的。',
      },
      { node: 'lefthook', text: '最后接 Git hooks，从这以后每次提交都会检查。' },
      { node: 'package-json', text: '脚本名照约定写，typecheck 不能改名，提交时按这个名字调用。' },
      { node: 'verify', text: '跑一次完整检查，确认都接上了。', code: 'pnpm verify' },
    ],
  },
  {
    id: 'agent',
    title: '让 agent 在项目里干活',
    description: '它读什么、被什么拦住',
    steps: [
      {
        node: 'agents-md',
        text: 'agent 开工前先读 AGENTS.md：常用命令、代码放哪、检查没过怎么办。',
      },
      {
        node: 'cmd-ai',
        text: '团队共用的规则和 skill 用 ruleo ai 同步进来，每个人用什么 AI 工具都拿得到。',
        code: 'pnpm ruleo ai init <团队仓库>\npnpm ruleo ai pull',
      },
      {
        node: 'cmd-info',
        text: '动手之前读一遍项目结构和分层，加 --json 给程序读。',
        code: 'pnpm ruleo info --json',
      },
      {
        node: 'cmd-check',
        text: '改完只查影响到的包。报错写明了怎么改，agent 照着改就行。',
        code: 'pnpm ruleo check --changed',
      },
      {
        node: 'lefthook-config',
        text: 'agent 如果想靠放宽规则过关，提交时会被 risky-paths 拦下，等人看过才放行。',
      },
    ],
  },
]
