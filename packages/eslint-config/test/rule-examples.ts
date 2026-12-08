/**
 * 规则正反例：文档站「Lint 规则」页的数据来源。
 *
 * 每个例子是 `fixtures/examples/<id>/` 下的一对文件：
 * - 反例：文件名以 bad / Bad 开头，用 `// expect: 规则名` 标记期望的报错
 * - 正例：文件名以 good / Good 开头，应当零报错
 *
 * 两个文件都会被样例测试（expectations.test.ts）真实 lint，所以文档里的例子不会和规则脱节。
 * 新增例子：在 fixtures/examples/ 下建目录放两个文件，再在下面的 RULE_EXAMPLES 里登记。
 */

import path from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'

import type { Diagnostic } from './helpers.ts'

import {
  runEslint,
  runOxlint,
  FIXTURES_DIR,
  EXPECT_MARKER,
  ruleDocumentationUrl,
} from './helpers.ts'

export const EXAMPLES_DIR = path.join(FIXTURES_DIR, 'examples')

export interface RuleExampleMeta {
  /** 对应 fixtures/examples/ 下的目录名 */
  id: string
  title: string
  category: string
  /** 为什么这样要求 */
  description: string
}

export const RULE_EXAMPLES: RuleExampleMeta[] = [
  {
    id: 'named-exports',
    title: '只用命名导出',
    category: '项目约定',
    description:
      '命名导出让全局搜索和重命名更可靠，导入方也不能随意改名。配置文件和 Vue SFC 除外。',
  },
  {
    id: 'no-const-enum',
    title: '不用 const enum',
    category: '项目约定',
    description:
      'const enum 依赖跨文件类型信息，与 isolatedModules / 类型擦除不兼容。用 as const 对象 + 联合类型代替。',
  },
  {
    id: 'type-imports',
    title: '类型导入写成 import type',
    category: 'TypeScript',
    description:
      '内联的 `{ type X }` 在编译后会留下一个空的副作用导入，统一写成顶层 `import type`，编译后整行被删除。',
  },
  {
    id: 'interface-over-type',
    title: '对象类型用 interface',
    category: 'TypeScript',
    description: '对象结构统一用 interface，联合类型、映射类型等 interface 表达不了的才用 type。',
  },
  {
    id: 'method-signature',
    title: '方法签名写成属性',
    category: 'TypeScript',
    description:
      '属性写法的函数类型在 strictFunctionTypes 下按逆变检查参数，方法写法则是双变的，更不安全。',
  },
  {
    id: 'no-any',
    title: '不用 any',
    category: 'TypeScript',
    description: 'any 会关掉类型检查并向外传染。不确定的输入用 unknown，再用类型守卫收窄。',
  },
  {
    id: 'ts-comment',
    title: '不用无说明的 @ts-ignore',
    category: 'TypeScript',
    description: '@ts-ignore 必须写明原因；更好的做法是修正类型，让注释没有存在的必要。',
  },
  {
    id: 'no-duplicate-imports',
    title: '同一模块只导入一次',
    category: '导入导出',
    description: '同一个模块分多行导入不好读，也容易在合并代码时产生冲突。',
  },
  {
    id: 'sort-imports',
    title: '导入按分组排序',
    category: '导入导出',
    description:
      '顺序：类型导入 → Node 内置和第三方 → 内部（@/、@ruleo/）→ 相对路径，组之间空一行；组内和花括号内都按长度从短到长。全部可以用 pnpm lint:fix 自动修复。',
  },
  {
    id: 'eqeqeq',
    title: '用 === 比较',
    category: 'JavaScript',
    description: '== 会做隐式类型转换，结果难以预测。',
  },
  {
    id: 'max-params',
    title: '参数不超过 4 个',
    category: 'JavaScript',
    description: '参数多了调用时容易传错顺序，改成一个对象参数，调用处能看到每个值的含义。',
  },
  {
    id: 'prefer-template',
    title: '用模板字符串拼接',
    category: 'JavaScript',
    description: '模板字符串比 + 拼接更易读，也避免数字与字符串相加的意外。',
  },
  {
    id: 'throw-new-error',
    title: '抛错用 new Error',
    category: 'unicorn',
    description: '内置构造函数统一用 new 调用，写法一致。',
  },
  {
    id: 'prefer-includes',
    title: '判断包含用 includes',
    category: 'unicorn',
    description: 'includes 直接表达意图，不用和 -1 比较。',
  },
  {
    id: 'rules-of-hooks',
    title: 'Hook 不能放在条件之后',
    category: 'React',
    description: 'React 依赖 Hook 的调用顺序，提前 return 或条件调用会让每次渲染的顺序不一致。',
  },
  {
    id: 'array-index-key',
    title: '不用数组下标做 key',
    category: 'React',
    description: '列表增删或排序后下标会变，React 会复用错误的组件状态。用数据自身的唯一 id。',
  },
  {
    id: 'v-for-key',
    title: 'v-for 必须带 key',
    category: 'Vue',
    description: '没有 key 时 Vue 按位置就地复用元素，列表变化后状态会错位。',
  },
  {
    id: 'block-lang',
    title: '<script> 必须写 lang="ts"',
    category: 'Vue',
    description:
      '项目统一用 TypeScript，不写 lang 时脚本按 JS 处理，类型检查和 TS 规则都不会生效。',
  },
  {
    id: 'alt-text',
    title: '图片要有替代文本',
    category: '无障碍',
    description:
      '读屏软件读不出图片内容，没有 alt 时只能读出文件名或地址。有内容的图片写说明，纯装饰的写 alt=""，读屏软件会跳过。',
  },
  {
    id: 'click-events-have-key-events',
    title: '可点击的元素要支持键盘',
    category: '无障碍',
    description:
      '给 <div> 绑定 @click，只用键盘的人聚焦不到也触发不了，读屏软件也不会告诉用户它能点。能用 <button>、<a> 就用它们，它们自带聚焦、回车触发和语义。',
  },
  {
    id: 'form-control-has-label',
    title: '表单控件要有标签',
    category: '无障碍',
    description:
      '没有标签的输入框，读屏软件只能读出「编辑框」，用户不知道该填什么；placeholder 输入后就消失，不能代替标签。用 <label> 包住控件，或写 aria-label。',
  },
  {
    id: 'unknown-classes',
    title: '热区类名要能被 Tailwind 生成',
    category: 'Tailwind',
    description:
      'Tailwind 对认不出的类名什么都不生成，也不报错，页面上看不出来。按项目的 CSS 入口检查热区类名 `hit-*`，数值写错（`hit-x-1.3` 不是 0.25 的倍数）会报。其他类名不检查，组件自己定义的类名不会误报。',
  },
  {
    id: 'deprecated-classes',
    title: '不用 Tailwind v3 的旧类名',
    category: 'Tailwind',
    description:
      'AI 的训练数据里大量是 v3 写法。v4 改了名的类（`flex-shrink-0` → `shrink-0`）可以自动修复；删掉的类（`bg-opacity-50`）在 v4 里什么都不生成，要改成新写法（`bg-black/50`）。',
  },
  {
    id: 'canonical-classes',
    title: '类名用 Tailwind 的规范写法',
    category: 'Tailwind',
    description:
      '同一个效果只留一种写法：能合并的合并（`w-8 h-8` → `size-8`），任意值能对上刻度的用刻度（`p-[0.5rem]` → `p-2`），important 写在末尾。全部可以自动修复。',
  },
  {
    id: 'class-order',
    title: '类名按 Tailwind 官方的顺序排列',
    category: 'Tailwind',
    description:
      '顺序和 Tailwind 官方的 Prettier 插件一致：布局在前、外观在后，带 `hover:` 这类前缀的排在最后。顺序固定后，diff 里只看得到真正增删的类名。可以自动修复，保存和提交时会自动排好。',
  },
  {
    id: 'hit-area-after',
    title: '热区和 after: 不写在同一个元素上',
    category: 'Tailwind',
    description:
      '热区（`hit-*`）用元素的 `::after` 实现，`after:` 写的也是同一个伪元素，两边互相覆盖，不是热区失效就是 after: 的内容错位。把 after: 的内容放到子元素上。',
  },
  {
    id: 'query-key',
    title: 'queryFn 用到的变量都写进 queryKey',
    category: 'TanStack Query',
    description:
      'TanStack Query 按 queryKey 缓存数据。queryFn 用到的参数没写进 key 时，参数变了也不会重新请求，页面上显示的是上一个参数的数据。需要传 tanstackQuery: true 开启。',
  },
  {
    id: 'es-toolkit',
    title: '工具函数用 es-toolkit',
    category: '项目约定',
    description:
      '同一件事只留一个工具库。lodash、lodash-es、underscore、ramda 改用 es-toolkit；es-toolkit/compat 是替换 lodash 用的兼容层，新代码也不用。原生 API 能做的直接用原生。',
  },
  {
    id: 'animation-frame',
    title: '逐帧执行用 @ruleo/frame',
    category: '项目约定',
    description:
      '各个组件各自调 requestAnimationFrame、在回调里先读后写时，读写交替让浏览器每帧反复计算布局。@ruleo/frame 让所有组件共用一个循环，读放 frame.read、写放 frame.render，所有的读都排在写前面。普通的界面动画先考虑 CSS transition、<Transition> 或 element.animate()。',
  },
  {
    id: 'no-focused-tests',
    title: '不残留 .only',
    category: '测试',
    description:
      '调试时留下的 describe/it/test.only 会让同文件的其他测试被静默跳过，CI 显示通过却漏测。调试完删掉 .only。',
  },
  {
    id: 'no-disabled-tests',
    title: '不跳过测试',
    category: '测试',
    description:
      '测试失败时用 .skip / xit 跳过比修好它省事，CI 却照样显示通过。修好测试；行为确实变了就改测试或删掉它。',
  },
  {
    id: 'disable-comment',
    title: '关掉规则要写原因',
    category: '项目约定',
    description:
      'eslint-disable 必须点名规则并用「-- 原因」写明为什么，review 时才看得出是不是在绕过检查。oxlint 也认 eslint-disable，不要写 oxlint-disable。',
  },
]

export type ExampleKind = 'bad' | 'good'

/** 文档展示用的诊断：位置已按去掉 expect 标记后的代码换算 */
interface ExampleDiagnostic extends Diagnostic {
  url: string | undefined
}

export interface ExampleSample {
  /** 相对 fixtures/examples/ 的路径 */
  file: string
  /** 代码语言，用于语法高亮 */
  lang: string
  /** 去掉 expect 标记后的代码 */
  code: string
  diagnostics: ExampleDiagnostic[]
}

export interface RuleExample extends RuleExampleMeta {
  bad: ExampleSample
  good: ExampleSample
}

/** 找到例子目录下的反例 / 正例文件 */
export function findExampleFile(id: string, kind: ExampleKind): string | undefined {
  const files = readdirSync(path.join(EXAMPLES_DIR, id))
  return files.find((file) => file.toLowerCase().startsWith(kind))
}

/** 去掉 expect 标记行，返回新代码和「原行号 → 新行号」的换算 */
function stripMarkers(source: string): { code: string; mapLine: (line: number) => number } {
  const kept: string[] = []
  const newLineOf: number[] = []
  // 去掉文件末尾的换行，避免展示时多出一个空行
  for (const text of source.trimEnd().split('\n')) {
    if (!EXPECT_MARKER.test(text)) kept.push(text)
    newLineOf.push(kept.length)
  }
  // 标记行本身映射到下一行（标记作用于下一行）
  return { code: kept.join('\n'), mapLine: (line) => newLineOf[line - 1] ?? line }
}

async function buildSample(id: string, kind: ExampleKind): Promise<ExampleSample> {
  const fileName = findExampleFile(id, kind)
  if (!fileName) throw new Error(`fixtures/examples/${id}/ 缺少 ${kind} 文件`)
  const file = path.join('examples', id, fileName)
  const source = readFileSync(path.join(FIXTURES_DIR, file), 'utf8')
  const { code, mapLine } = stripMarkers(source)
  const diagnostics = [...runOxlint(file), ...(await runEslint(file))]
    .map((d) => ({
      ...d,
      line: mapLine(d.line),
      endLine: mapLine(d.endLine),
      url: ruleDocumentationUrl(d.rule),
    }))
    .toSorted((a, b) => a.line - b.line || a.column - b.column)
  return { file: path.join(id, fileName), lang: path.extname(fileName).slice(1), code, diagnostics }
}

/** 真实运行 oxlint + ESLint，生成所有例子的数据 */
export function buildRuleExamples(): Promise<RuleExample[]> {
  return Promise.all(
    RULE_EXAMPLES.map(async (meta) => ({
      ...meta,
      bad: await buildSample(meta.id, 'bad'),
      good: await buildSample(meta.id, 'good'),
    })),
  )
}
