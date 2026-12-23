import type { Config } from '../types.ts'

import { GLOB_VUE, GLOB_NODE } from '../globs.ts'

const USE_ES_TOOLKIT =
  '工具函数用 es-toolkit（import { debounce } from "es-toolkit"），原生 API 能做的（数组、对象、字符串方法、structuredClone）直接用原生。'

/**
 * 工具函数库统一用 es-toolkit：同一件事只留一个库，AI 也不会在 lodash 和 es-toolkit 之间来回换。
 * `es-toolkit/compat` 是为了逐步替换 lodash 而做的兼容层（行为和 lodash 完全一致，体积和性能都不如主入口），新代码不用它
 */
const RESTRICTED_IMPORTS = {
  paths: [
    ...['lodash', 'lodash-es', 'underscore', 'ramda'].map((name) => ({
      name,
      message: USE_ES_TOOLKIT,
    })),
    {
      name: 'es-toolkit/compat',
      message:
        'es-toolkit/compat 是替换 lodash 用的兼容层，新代码从 es-toolkit 主入口引入（import { debounce } from "es-toolkit"）。',
    },
  ],
  patterns: [
    // lodash/debounce、lodash-es/debounce、lodash.debounce（单个函数的包）
    { regex: String.raw`^(lodash(-es)?/|lodash\.)`, message: USE_ES_TOOLKIT },
    {
      group: ['es-toolkit/compat/*'],
      message: 'es-toolkit/compat 是替换 lodash 用的兼容层，新代码从 es-toolkit 主入口引入。',
    },
  ],
}

/**
 * `import('lodash')`：no-restricted-imports 只看静态的 import / export，动态导入用语法选择器拦，范围和上面一致。
 * 正则里的 `/` 写成 `\\u002F`：选择器用 `/` 包住正则
 */
const RESTRICTED_DYNAMIC_IMPORTS = [
  {
    selector: String.raw`ImportExpression[source.value=/^(lodash|lodash-es|underscore|ramda)$|^lodash(-es)?\u002F|^lodash\./]`,
    message: USE_ES_TOOLKIT,
  },
  {
    selector: String.raw`ImportExpression[source.value=/^es-toolkit\u002Fcompat($|\u002F)/]`,
    message:
      'es-toolkit/compat 是替换 lodash 用的兼容层，新代码从 es-toolkit 主入口引入（import("es-toolkit")）。',
  },
]

const USE_NAMED_EXPORT = '使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）'

/**
 * 报错分行写：第一行是一句完整的改法（只显示第一行的地方也看得懂），下面逐个列出三步。
 * 每行都以两个空格缩进，在终端的报错列表里和规则名、位置分得开
 */
const USE_FRAME = [
  '不要直接调用 requestAnimationFrame，逐帧执行改用 @ruleo/frame（import { frame, cancelFrame } from "@ruleo/frame"）：',
  '  frame.read(回调)    读 DOM：尺寸、位置、滚动距离',
  '  frame.update(回调)  计算：根据读到的值和时间算出要写的值，不碰 DOM',
  '  frame.render(回调)  写 DOM：样式、类名、属性',
  '  每帧先执行所有 read，再执行所有 update，最后执行所有 render，浏览器只计算一次布局；第二个参数传 true 每帧都执行，用 cancelFrame 取消',
  '  普通的界面动画（显示隐藏、展开收起、hover）先用 CSS transition、Vue 的 <Transition> 或 element.animate()，不需要逐帧执行',
].join('\n')

/**
 * 不直接调用 requestAnimationFrame：各个组件各自先读后写时，读写交替让浏览器每帧反复计算布局。
 * 统一经过 @ruleo/frame（所有回调共用一个循环，按读 → 计算 → 写的顺序执行，一个回调出错不影响其他回调）
 */
const ANIMATION_FRAME_GLOBALS = ['requestAnimationFrame', 'cancelAnimationFrame']

export function project(): Config[] {
  return [
    {
      name: 'ruleo/project/rules',
      rules: {
        'no-restricted-imports': ['error', RESTRICTED_IMPORTS],
        'no-restricted-globals': [
          'error',
          ...ANIMATION_FRAME_GLOBALS.map((name) => ({ name, message: USE_FRAME })),
        ],
        // window.requestAnimationFrame 这类写法绕过上一条
        'no-restricted-properties': [
          'error',
          ...['window', 'globalThis', 'self'].flatMap((object) =>
            ANIMATION_FRAME_GLOBALS.map((property) => ({ object, property, message: USE_FRAME })),
          ),
        ],
        'no-restricted-syntax': [
          'error',
          'WithStatement',
          'DebuggerStatement',
          'LabeledStatement',
          'TSEnumDeclaration[const=true]',
          'TSExportAssignment',
          { selector: 'ExportDefaultDeclaration', message: USE_NAMED_EXPORT },
          // export { x as default }、export { default } from './x' 也是默认导出
          { selector: 'ExportSpecifier[exported.name="default"]', message: USE_NAMED_EXPORT },
          ...RESTRICTED_DYNAMIC_IMPORTS,
        ],
      },
    },
    {
      // 工具配置文件、Vue SFC（Options API 的 `export default {}`）按约定需要默认导出
      name: 'ruleo/project/default-export-allowed',
      files: [...GLOB_NODE, GLOB_VUE],
      rules: {
        'no-restricted-syntax': [
          'error',
          'TSEnumDeclaration[const=true]',
          'TSExportAssignment',
          ...RESTRICTED_DYNAMIC_IMPORTS,
        ],
      },
    },
  ]
}
