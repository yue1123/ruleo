/**
 * ai：把团队仓库里的 rules、skills、MCP 和 hooks 按各个 AI 工具的格式同步进它们读的位置（参考 Tencent/teamai-cli）。
 *
 *   pnpm ruleo ai init <团队仓库>   接入：把团队仓库拉到 ~/.ruleo/ai/ 下，记下配置，不写任何工具的文件
 *   pnpm ruleo ai pull               拉取团队仓库，写进各工具的目录；只改 ruleo 自己写过的文件
 *   pnpm ruleo ai status             不拉取，看本地和团队仓库差了什么（有差异时退出码 1）；只写 pnpm ruleo ai 时就是它
 *   pnpm ruleo ai push [文件]        把你改过的、新建的 rules 和 skills 推到团队仓库的一个新分支
 *   pnpm ruleo ai approve            看过团队的 hook、会自动执行的 skill 以后同意它：没同意的、改过内容的都不写进工具
 *   pnpm ruleo ai auto-sync <on|off> 会话开始时自动在后台 pull，默认关
 *   pnpm ruleo ai role <角色>       选角色：团队仓库 roles/<角色>/ 下的只给选了它的人
 *   pnpm ruleo ai pin <版本>        固定在团队仓库的某个分支、tag 或提交（unpin 解除）
 *   pnpm ruleo ai uninstall          撤回 ruleo 写过的内容，可以选只撤哪几个工具的
 *   pnpm ruleo ai install            把单独卸载过的工具加回来
 *
 * 入口只放声明：同步的实现执行到时才加载。
 */

import { TOOL_IDS } from './tools.ts'
import { definePlugin, defineArguments } from '../../index.ts'

const SCOPE = {
  type: 'string',
  choices: ['workspace', 'user'],
  description: 'workspace：当前项目；user：家目录。不写时处理接入过的全部',
} as const

const DRY_RUN = { type: 'boolean', description: '只列出会改什么，不改任何文件' } as const

export const initArguments = defineArguments({
  positionals: [{ name: 'repo', description: '团队仓库的 git 地址或本地路径', required: true }],
  options: {
    scope: {
      ...SCOPE,
      description:
        'workspace 写进当前项目（默认；在家目录里运行时是 user），user 写进家目录、所有项目都生效',
    },
    tool: {
      type: 'string',
      multiple: true,
      choices: TOOL_IDS,
      description: '只给这些工具同步；不写时给机器上装了的全部',
    },
    role: {
      type: 'string',
      multiple: true,
      description: '选角色（团队仓库 roles/ 下的目录名），先写的优先',
    },
    force: { type: 'boolean', description: '已经接入过时，换成这个团队仓库' },
  },
})

export const pullArguments = defineArguments({
  options: {
    scope: SCOPE,
    force: {
      type: 'boolean',
      description: '你改过的、不是 ruleo 写的同名文件和 MCP 条目也覆盖，团队删掉的也删',
    },
    'dry-run': DRY_RUN,
    background: {
      type: 'boolean',
      description:
        '自动同步用的：不输出、不报错，结果写进 ~/.ruleo/ai/auto-sync.log，刚同步过就跳过',
    },
  },
})

export const statusArguments = defineArguments({ options: { scope: SCOPE } })

export const roleArguments = defineArguments({
  positionals: [
    { name: 'roles', description: '选哪些角色，先写的优先；不写时只列出来', variadic: true },
  ],
  options: {
    scope: { ...SCOPE, description: 'workspace 或 user；两个都接入了、要改的时候必须写' },
    clear: { type: 'boolean', description: '一个角色都不选，只要公共的' },
  },
})

export const approveArguments = defineArguments({
  positionals: [
    {
      name: 'names',
      description:
        '同意哪些 hook 和 skill（写成 skill:名字）；没有终端时写成 名字@版本。不写时逐个问',
      variadic: true,
    },
  ],
  options: { scope: SCOPE },
})

export const autoSyncArguments = defineArguments({
  positionals: [
    {
      name: 'state',
      description: 'on 打开，off 关掉；不写时只看现在开着哪些',
    },
  ],
  options: {
    scope: SCOPE,
    tool: {
      type: 'string',
      multiple: true,
      choices: TOOL_IDS,
      description: '只开关这些工具的；不写时是在用的全部',
    },
  },
})

export const pushArguments = defineArguments({
  positionals: [
    {
      name: 'files',
      description: '推哪些文件或目录；不写时是改过的全部，新建的要写出来',
      variadic: true,
    },
  ],
  options: {
    scope: { ...SCOPE, description: 'workspace 或 user；两个都接入了时必须写' },
    message: { type: 'string', short: 'm', description: '提交信息；不写时列出改了哪些文件' },
    yes: { type: 'boolean', short: 'y', description: '不提问，直接推；没有终端时必须写' },
    'dry-run': { type: 'boolean', description: '只列出会推什么，不推' },
  },
})

export const pinArguments = defineArguments({
  positionals: [
    { name: 'ref', description: '团队仓库的分支、tag 或提交号（至少 7 位）', required: true },
  ],
  options: { scope: { ...SCOPE, description: 'workspace 或 user；两个都接入了时必须写' } },
})

export const unpinArguments = defineArguments({
  options: { scope: { ...SCOPE, description: 'workspace 或 user；两个都接入了时必须写' } },
})

export const uninstallArguments = defineArguments({
  options: {
    scope: SCOPE,
    tool: {
      type: 'string',
      multiple: true,
      choices: TOOL_IDS,
      description: '只卸载这些工具；不写时在终端里勾选，没有终端时全部卸载',
    },
    yes: { type: 'boolean', short: 'y', description: '不提问，全部卸载' },
    force: { type: 'boolean', description: '你改过的文件和 MCP 条目也删掉' },
    'dry-run': DRY_RUN,
  },
})

export const installArguments = defineArguments({
  options: {
    scope: SCOPE,
    tool: {
      type: 'string',
      multiple: true,
      required: true,
      choices: TOOL_IDS,
      description: '把这些工具加回来，马上写进它们的内容',
    },
    force: {
      type: 'boolean',
      description: '你改过的、不是 ruleo 写的同名文件和 MCP 条目也覆盖',
    },
    'dry-run': DRY_RUN,
  },
})

export const ai = definePlugin({
  name: 'ai',
  apiVersion: 1,
  commands: {
    ai: {
      description: '把团队仓库里的 rules、skills、MCP 和 hooks 同步进各个 AI 工具',
      default: 'status',
      subcommands: {
        init: {
          description: '接入团队仓库：克隆到 ~/.ruleo/ai/、记下配置，不写任何工具的文件',
          args: initArguments,
          run: () => import('./init.ts'),
        },
        pull: {
          description: '拉取团队仓库，写进各个 AI 工具；只改 ruleo 自己写过的',
          args: pullArguments,
          run: () => import('./pull.ts'),
        },
        status: {
          description: '不拉取，列出和团队仓库还差什么；有差别时退出码 1',
          args: statusArguments,
          run: () => import('./status.ts'),
        },
        push: {
          description: '把改过的、新建的 rules 和 skills 推到团队仓库的新分支',
          args: pushArguments,
          run: () => import('./push.ts'),
        },
        approve: {
          description: '看团队的 hook 和 skill 会自动执行什么，同意以后 pull 才写进工具',
          args: approveArguments,
          run: () => import('./approve.ts'),
        },
        'auto-sync': {
          description: '会话开始时自动在后台 pull，默认关；可以随时开关',
          args: autoSyncArguments,
          run: () => import('./auto-sync.ts'),
        },
        role: {
          description: '看有哪些角色、选自己的角色，下次 pull 生效',
          args: roleArguments,
          run: () => import('./role.ts'),
        },
        pin: {
          description: '固定在团队仓库的某个分支、tag 或提交，下次 pull 生效',
          args: pinArguments,
          run: () => import('./pin.ts'),
        },
        unpin: {
          description: '解除固定，跟着团队仓库的默认分支',
          args: unpinArguments,
          run: () => import('./unpin.ts'),
        },
        install: {
          description: '把单独卸载过的工具加回来',
          args: installArguments,
          run: () => import('./install.ts'),
        },
        uninstall: {
          description: '撤回 ruleo 写过的内容，可以只撤某几个工具的',
          args: uninstallArguments,
          run: () => import('./uninstall.ts'),
        },
      },
    },
  },
})
