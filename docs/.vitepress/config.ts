import type { DefaultTheme } from 'vitepress'

import { render } from 'pele'
import Icons from 'unplugin-icons/vite'
import { defineConfig } from 'vitepress'
import { createRequire } from 'node:module'
import markdownItPele from 'markdown-it-pele'

import { sketch } from './sketch.ts'

interface IconifySet {
  prefix: string
  width?: number
  height?: number
  icons: Record<string, { body: string; width?: number; height?: number }>
}

const require = createRequire(import.meta.url)

// Tree view 里 `defaultIconPack: tabler` 的图标（Iconify 的 JSON 图标集）
const TABLER_ICONS = require('@iconify-json/tabler/icons.json') as IconifySet

// 品牌图标（导航栏的 npm 等），和 VitePress 社交链接内置的图标同一来源
const SIMPLE_ICONS = require('@iconify-json/simple-icons/icons.json') as IconifySet

const ICON_SETS: Record<string, IconifySet> = {
  [TABLER_ICONS.prefix]: TABLER_ICONS,
  [SIMPLE_ICONS.prefix]: SIMPLE_ICONS,
}

// pele 内置的文件夹、文件图标也换成 Tabler 的，和其他图标保持同一种线条风格
const BUILTIN_ALIASES: Record<string, string> = {
  'mermaid-treeview:file': 'file',
  'mermaid-treeview:folder': 'folder',
}

/** pele 渲染图标时按「图标包:名字」查找；找不到时用 pele 内置的图标 */
function resolveIcon(name: string): string | undefined {
  const [pack, iconName = ''] = name.split(':', 2)
  const tablerName = pack === TABLER_ICONS.prefix ? iconName : BUILTIN_ALIASES[name]
  const icon = tablerName === undefined ? undefined : TABLER_ICONS.icons[tablerName]
  if (!icon) return
  // Iconify 图标集没写尺寸时默认 16
  const width = icon.width ?? TABLER_ICONS.width ?? 16
  const height = icon.height ?? TABLER_ICONS.height ?? 16
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${icon.body}</svg>`
}

/**
 * 导航栏里用图标代替文字的链接：图标按 Iconify 的「图标集:名字」取，文字用于读屏和移动端菜单。
 * VitePress 用 v-html 渲染导航的 text，所以这里返回 HTML；对应的样式在 theme/style.css 的 .nav-icon。
 * 页面组件里的图标用 unplugin-icons 引入（`~icons/图标集/名字`），见 vite.plugins
 */
function navIcon(id: string, label: string): string {
  const [prefix = '', name = ''] = id.split(':', 2)
  const set = ICON_SETS[prefix]
  const icon = set?.icons[name]
  if (!set || !icon)
    throw new Error(`找不到图标 ${id}，可用的图标集：${Object.keys(ICON_SETS).join('、')}`)
  const size = set.width ?? 24
  // 自闭合的 <path ... /> 写成 <path ...></path>：浏览器解析后就是这样，
  // Vue hydration 会逐字比对 v-html 的 innerHTML，写法不同就报 mismatch
  const body = icon.body.replaceAll(/<(\w+)([^>]*?)\s*\/>/g, '<$1$2></$1>')
  return `<svg class="nav-icon" viewBox="0 0 ${size} ${size}" aria-hidden="true">${body}</svg><span class="nav-icon-label">${label}</span>`
}

// pele 图表的配色用 CSS 变量，对应到 VitePress 的主题变量，暗色模式下跟着切换
const PELE_THEME = `
.pele-diagram {
  --pele-bg: var(--vp-c-bg);
  --pele-fg: var(--vp-c-text-1);
  --pele-muted: var(--vp-c-text-2);
  /* 手绘线条用深色、加粗（见下方 .pele-sketch），接近 Excalidraw 的默认笔触 */
  --pele-line: var(--vp-c-text-2);
  --pele-surface: var(--vp-c-bg-soft);
  --pele-surface-alt: var(--vp-c-default-soft);
  --pele-border: var(--vp-c-text-2);
  --pele-accent: var(--vp-c-brand-1);
  /* 手绘风格的图配手写字体：英文 Patrick Hand，中文霞鹜文楷 */
  --pele-font: 'Patrick Hand', 'LXGW WenKai TC', var(--vp-font-family-base);
  --pele-font-mono: var(--vp-font-family-mono);
  margin: 16px 0;
  overflow-x: auto;
}
.pele-diagram .pele-sketch { stroke-width: 1.5px; }
`

// 文档里手写的示意图（终端输出、弹窗）的样式，以及 mermaid 图里用 `class 节点 ghHit` 标出的节点的样式。
// 配色跟随 VitePress 的主题变量；pele 的 classDef 不接受 var()，所以节点的强调色写在这里
const FIGURE_STYLE = `
.gh-fig { margin: 16px 0; }
.gh-fig figcaption { margin-top: 8px; font-size: 13px; color: var(--vp-c-text-2); text-align: center; }
.gh-term { border: 1px solid var(--vp-c-border); border-radius: 8px; background: var(--vp-c-bg-soft); font-family: var(--vp-font-family-mono); font-size: 13px; line-height: 1.7; overflow: hidden; }
.gh-term-title { padding: 6px 12px; border-bottom: 1px solid var(--vp-c-border); font-family: var(--vp-font-family-base); font-size: 12px; color: var(--vp-c-text-2); }
.gh-term-body { padding: 10px 12px; white-space: pre-wrap; word-break: break-word; }
.gh-term-plain { font-family: var(--vp-font-family-base); white-space: normal; }
.gh-part { display: grid; grid-template-columns: minmax(0, 1fr) 13em; gap: 12px; padding: 8px 12px; border-left: 3px solid var(--gh-c); }
.gh-part + .gh-part { border-top: 1px dashed var(--vp-c-border); }
.gh-part > span:first-child { white-space: pre-wrap; word-break: break-word; }
.gh-part > span:last-child { font-family: var(--vp-font-family-base); font-size: 12px; color: var(--gh-c); }
.gh-part-1 { --gh-c: var(--vp-c-danger-1); }
.gh-part-2 { --gh-c: var(--vp-c-text-2); }
.gh-part-3 { --gh-c: var(--vp-c-brand-1); }
.gh-dialog { max-width: 420px; margin: 0 auto; padding: 14px 16px; border: 1px solid var(--vp-c-border); border-radius: 8px; background: var(--vp-c-bg-elv); box-shadow: var(--vp-shadow-2); font-family: var(--vp-font-family-base); font-size: 13px; line-height: 1.6; }
.gh-dialog-title { margin-bottom: 6px; font-weight: 600; }
.gh-dialog-btns { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.gh-btn { padding: 2px 12px; border: 1px solid var(--vp-c-border); border-radius: 4px; font-size: 12px; }
.gh-btn-primary { border-color: transparent; background: var(--vp-c-brand-3); color: var(--vp-c-white); }
.pele-diagram .ghHit > :is(rect, path, polygon) { stroke: var(--vp-c-brand-1); stroke-width: 2px; }
.pele-diagram .ghGood > :is(rect, path, polygon) { stroke: var(--vp-c-green-1); stroke-width: 2px; }
.pele-diagram .ghBad > :is(rect, path, polygon) { stroke: var(--vp-c-red-1); stroke-width: 2px; }
.pele-diagram .ghSkip > :is(rect, path, polygon) { stroke-dasharray: 4 4; }
.pele-diagram .ghSkip { opacity: 0.6; }
.gh-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }
@media (max-width: 720px) {
  .gh-cols { grid-template-columns: minmax(0, 1fr); }
  .gh-part { grid-template-columns: minmax(0, 1fr); gap: 4px; }
}
`

/**
 * 导航按读者的任务分成四类，具体的包放在各类的侧边栏分组里：
 * 指南（入门和日常使用）、参考（规则、预设、选项）、设计（原理和架构决策）、贡献（维护者）。
 * 例外是 CLI：命令行 ruleo 的使用、参考、写插件和开发都收在自己的栏目里（docs/cli/），不拆进四类。
 * 「地图」只有一页（docs/map.md），用一张可以展开的思维导图呈现全部内容和它们的关系，数据在 .vitepress/map/。
 * 一页该放哪一类的判断标准见 docs/contributing/docs.md
 */
const NAV: DefaultTheme.NavItem[] = [
  { text: '指南', link: '/guide/', activeMatch: '^/guide/' },
  { text: '地图', link: '/map', activeMatch: '^/map' },
  {
    text: '参考',
    activeMatch: '^/reference/',
    items: [
      { text: '总览', link: '/reference/' },
      {
        text: '常查',
        items: [
          { text: 'Lint 规则', link: '/reference/eslint/rules' },
          { text: '依赖检查：Vue 预设', link: '/reference/depcheck/vue' },
          { text: '依赖检查：React 预设', link: '/reference/depcheck/react' },
          { text: 'conventions() 选项', link: '/reference/vite/conventions' },
          { text: 'tsconfig 预设', link: '/reference/typescript' },
          { text: 'Git hooks 规则', link: '/reference/git-hooks/rules' },
          { text: '创建项目的参数', link: '/reference/create' },
          { text: 'ruleo 的命令', link: '/cli/reference' },
        ],
      },
    ],
  },
  { text: 'CLI', link: '/cli/', activeMatch: '^/cli/' },
  { text: '设计', link: '/design/', activeMatch: '^/design/' },
  { text: '贡献', link: '/contributing/', activeMatch: '^/contributing/' },
  { text: 'TODO', link: '/todo', activeMatch: '^/todo' },
  {
    text: navIcon('simple-icons:npm', 'Packages'),
    link: '/packages/',
    activeMatch: '^/packages/',
  },
]

/**
 * 指南按「从入门到深入」分四层，读者从上往下读：
 * 开始（是什么、创建项目）→ 基础（生成的项目里有什么、每天怎么用）→ 工具（每个工具的细节）→ 进阶（已有项目、monorepo、模板）。
 * 工具分组默认折叠，分组标题链接到这个工具的概览页；子页在侧边栏里用短名字，
 * 页脚的「上一篇 / 下一篇」脱离了分组，用 docFooterText 带上工具名
 */
function toolGroup(
  tool: string,
  base: string,
  pages: { text: string; link: string; footer: string }[],
): DefaultTheme.SidebarItem {
  return {
    text: tool,
    link: `${base}/`,
    collapsed: true,
    items: pages.map((page) => ({
      text: page.text,
      link: `${base}/${page.link}`,
      docFooterText: page.footer,
    })),
  }
}

const GUIDE_SIDEBAR: DefaultTheme.SidebarItem[] = [
  {
    text: '开始',
    items: [
      { text: '简介', link: '/guide/' },
      { text: '快速开始', link: '/guide/getting-started' },
    ],
  },
  {
    text: '基础',
    items: [
      { text: '认识生成的项目', link: '/guide/project' },
      { text: '日常开发流程', link: '/guide/workflow' },
      { text: '调整规则', link: '/guide/customize' },
      { text: '编辑器设置', link: '/guide/editor' },
    ],
  },
  {
    text: '工具',
    items: [
      { text: 'TypeScript', link: '/guide/typescript' },
      toolGroup('ESLint', '/guide/eslint', [
        { text: '处理报错', link: 'fixing', footer: '处理 ESLint 报错' },
        { text: '定制规则', link: 'customize', footer: '定制 ESLint 规则' },
        { text: '与 oxlint 分工', link: 'oxlint', footer: '与 oxlint 分工' },
        { text: '常见问题', link: 'faq', footer: 'ESLint 常见问题' },
      ]),
      toolGroup('Stylelint', '/guide/stylelint', [
        { text: '处理报错', link: 'fixing', footer: '处理 Stylelint 报错' },
        { text: '定制规则', link: 'customize', footer: '定制 Stylelint 规则' },
        { text: '常见问题', link: 'faq', footer: 'Stylelint 常见问题' },
      ]),
      toolGroup('依赖检查', '/guide/depcheck', [
        { text: '处理报错', link: 'fixing', footer: '处理依赖检查报错' },
        { text: '定制规则', link: 'customize', footer: '定制依赖检查规则' },
        { text: '常见问题', link: 'faq', footer: '依赖检查常见问题' },
      ]),
      toolGroup('Vite', '/guide/vite', [
        { text: '处理报错', link: 'fixing', footer: '处理 Vite 报错' },
        { text: '常见问题', link: 'faq', footer: 'Vite 常见问题' },
      ]),
      toolGroup('Git hooks', '/guide/git-hooks', [
        { text: '日常使用', link: 'daily-use', footer: 'Git hooks：日常使用' },
        {
          text: '保持提交历史是一条直线',
          link: 'linear-history',
          footer: '保持提交历史是一条直线',
        },
        { text: '配置与定制', link: 'configuration', footer: 'Git hooks：配置与定制' },
        { text: '与 AI agent 协作', link: 'ai-agents', footer: '与 AI agent 协作' },
        { text: '常见问题', link: 'faq', footer: 'Git hooks 常见问题' },
      ]),
      { text: 'Tailwind 工具类', link: '/guide/tailwind' },
    ],
  },
  {
    text: '进阶',
    items: [
      { text: '创建项目的更多用法', link: '/guide/create/' },
      {
        text: '接入已有项目',
        link: '/guide/existing-project',
        collapsed: true,
        items: [
          { text: 'ESLint', link: '/guide/eslint/setup', docFooterText: '接入 ESLint' },
          { text: 'Stylelint', link: '/guide/stylelint/setup', docFooterText: '接入 Stylelint' },
          { text: '依赖检查', link: '/guide/depcheck/setup', docFooterText: '接入依赖检查' },
          { text: 'Vite', link: '/guide/vite/setup', docFooterText: '接入 Vite' },
          { text: 'Git hooks', link: '/guide/git-hooks/setup', docFooterText: '接入 Git hooks' },
        ],
      },
      { text: 'Monorepo：turbo-discover', link: '/guide/turbo' },
      { text: '维护模板仓库', link: '/guide/create/templates' },
    ],
  },
]

const REFERENCE_SIDEBAR: DefaultTheme.SidebarItem[] = [
  { text: '参考', items: [{ text: '总览', link: '/reference/' }] },
  { text: 'TypeScript', items: [{ text: 'tsconfig 预设', link: '/reference/typescript' }] },
  {
    text: 'ESLint',
    items: [
      { text: 'Lint 规则', link: '/reference/eslint/rules' },
      { text: 'ESLint 规则集的构成', link: '/reference/eslint/ruleset' },
    ],
  },
  {
    text: 'Stylelint',
    items: [
      { text: 'Stylelint 规则集的构成', link: '/reference/stylelint/ruleset' },
      { text: '减弱动态效果', link: '/reference/stylelint/reduced-motion' },
    ],
  },
  { text: 'Tailwind', items: [{ text: '热区', link: '/reference/tailwind/hit-area' }] },
  { text: '逐帧执行', items: [{ text: '@ruleo/frame', link: '/reference/frame' }] },
  {
    text: '依赖检查',
    items: [
      { text: 'Vue 预设', link: '/reference/depcheck/vue' },
      { text: 'React 预设', link: '/reference/depcheck/react' },
      { text: '通用规则', link: '/reference/depcheck/common' },
    ],
  },
  {
    text: 'Vite',
    items: [{ text: 'conventions() 选项', link: '/reference/vite/conventions' }],
  },
  { text: 'Git hooks', items: [{ text: 'Git hooks 规则', link: '/reference/git-hooks/rules' }] },
  { text: '创建项目', items: [{ text: 'create-ruleo / ruleo create', link: '/reference/create' }] },
]

const DESIGN_SIDEBAR: DefaultTheme.SidebarItem[] = [
  {
    text: '设计',
    items: [
      { text: '设计总览', link: '/design/' },
      { text: 'Git hooks 工作原理', link: '/design/git-hooks/how-it-works' },
      { text: 'Git hooks 设计理念', link: '/design/git-hooks/principles' },
      { text: '逐帧执行的工作原理', link: '/design/frame/how-it-works' },
      { text: '图解：一帧里的事件循环', link: '/design/frame/event-loop' },
    ],
  },
  { text: '架构决策', items: [{ text: '总览与写法', link: '/design/decisions/' }] },
  {
    text: '仓库与工程',
    items: [
      { text: 'Monorepo：pnpm + Turborepo', link: '/design/decisions/monorepo' },
      { text: '依赖的供应链防护', link: '/design/decisions/supply-chain' },
      { text: '发版：Changesets + 可信发布', link: '/design/decisions/release' },
      { text: 'turbo 配置：发现程序', link: '/design/decisions/turbo-discover' },
      { text: '创建项目：独立模板仓库', link: '/design/decisions/create' },
      { text: 'TypeScript 配置', link: '/design/decisions/typescript' },
      { text: 'Vite 共享配置：conventions()', link: '/design/decisions/vite-config' },
      { text: 'Tailwind 工具类', link: '/design/decisions/tailwind-utilities' },
      { text: '多语言图片：生成 CSS 变量', link: '/design/decisions/i18n-images' },
      { text: '文档站：VitePress', link: '/design/decisions/docs-site' },
      { text: '包列表：构建时从 npm 拉取', link: '/design/decisions/packages-page' },
    ],
  },
  {
    text: '代码检查',
    items: [
      { text: 'Lint：ESLint 为主，oxlint 为辅', link: '/design/decisions/lint' },
      { text: '样式检查：stylelint', link: '/design/decisions/stylelint' },
      { text: '依赖检查：dependency-cruiser', link: '/design/decisions/depcheck' },
      { text: '未使用代码：Knip', link: '/design/decisions/knip' },
      { text: '真实浏览器冒烟测试：Playwright', link: '/design/decisions/e2e' },
      { text: '改动过的测试重复跑', link: '/design/decisions/repeat-tests' },
      { text: 'Git hooks：lefthook', link: '/design/decisions/git-hooks' },
    ],
  },
  {
    text: '应用架构',
    items: [
      { text: '应用分层与依赖约束', link: '/design/decisions/layering' },
      { text: '状态管理：TanStack Query + zustand', link: '/design/decisions/state' },
      {
        text: '数据请求和工具库：Query、MSW、es-toolkit',
        link: '/design/decisions/data-libraries',
      },
      { text: '请求层：项目内的本地包', link: '/design/decisions/http-layer' },
      { text: '逐帧执行：自己实现 @ruleo/frame', link: '/design/decisions/frame' },
    ],
  },
  {
    text: '提议中',
    items: [
      { text: 'ruleo CLI：命令与插件机制', link: '/design/decisions/ruleo-cli' },
      { text: 'CLI 与 skill', link: '/design/decisions/cli-skills' },
      { text: '浏览器兼容：现代档和兼容档', link: '/design/decisions/browser-tiers' },
    ],
  },
]

const CONTRIBUTING_SIDEBAR: DefaultTheme.SidebarItem[] = [
  {
    text: '贡献',
    items: [
      { text: '在仓库里开发', link: '/contributing/' },
      { text: '新增一个共享包', link: '/contributing/new-package' },
      { text: '写文档与架构决策', link: '/contributing/docs' },
      { text: '发版', link: '/contributing/release' },
    ],
  },
  {
    text: '维护各包',
    items: [
      { text: 'ESLint', link: '/contributing/eslint' },
      { text: 'Stylelint', link: '/contributing/stylelint' },
      { text: '依赖检查', link: '/contributing/depcheck' },
      { text: 'Vite', link: '/contributing/vite' },
      { text: 'Tailwind', link: '/contributing/tailwind' },
      { text: '@ruleo/frame', link: '/contributing/frame' },
      { text: 'Git hooks', link: '/contributing/git-hooks' },
      { text: '创建项目', link: '/contributing/create' },
    ],
  },
]

/**
 * CLI（ruleo）自己一个栏目，按读者分三组：用它的人（装上、每个命令怎么用、按条目查）、
 * 给团队加命令的人（写插件）、改 ruleo 本身的人（开发）。
 * create 和 turbo-discover 的指南留在「指南」里（创建项目是指南的主线），从命令一览链接过去
 */
const CLI_SIDEBAR: DefaultTheme.SidebarItem[] = [
  {
    text: '开始',
    items: [
      { text: '概览和命令一览', link: '/cli/' },
      { text: '安装、卸载和更新', link: '/cli/install' },
    ],
  },
  {
    text: '使用',
    items: [
      { text: '每个命令怎么用', link: '/cli/usage', docFooterText: '使用 ruleo' },
      { text: '命令参考', link: '/cli/reference', docFooterText: 'ruleo 的命令参考' },
    ],
  },
  {
    text: '插件',
    items: [
      { text: '写一个插件', link: '/cli/plugins' },
      { text: '插件 API', link: '/cli/plugin-api' },
    ],
  },
  {
    text: '开发',
    items: [
      { text: '开发 ruleo', link: '/cli/development' },
      { text: '实施方案', link: '/cli/roadmap', docFooterText: 'ruleo CLI 实施方案' },
    ],
  },
]

export default defineConfig({
  lang: 'zh-CN',
  title: 'ruleo',
  description: '探索 AI 时代前端架构的实验项目：架构选型与原因',
  // 发布在 GitHub Pages 的子路径下（.github/workflows/docs.yml）。Markdown 和导航里的链接会自动带上它，
  // 组件里的站内链接要自己用 withBase()
  base: '/ruleo/',
  cleanUrls: true,
  lastUpdated: true,
  head: [
    // 字体（Google Fonts）：Geist / Geist Mono 是正文和代码字体（见 theme/style.css），
    // Patrick Hand / 霞鹜文楷是图里的手写字体（见 PELE_THEME）
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@100..900&family=Patrick+Hand&family=LXGW+WenKai+TC&display=swap',
      },
    ],
    ['style', {}, PELE_THEME],
    ['style', {}, FIGURE_STYLE],
  ],
  vite: {
    // 组件里用 `import IconX from '~icons/tabler/x'` 引入 Iconify 图标，按需打包，不加载整个图标集
    plugins: [Icons({ compiler: 'vue3' })],
  },
  markdown: {
    config(md) {
      // ```mermaid 代码块在构建时渲染成内联 SVG，浏览器端不需要 JS
      md.use(markdownItPele, {
        lang: ['pele', 'mermaid'],
        // 直接调 pele 的 render() 拿到 RenderResult，再把其中的 svg 交给 sketch 改成手绘风格（见 sketch.ts）。
        // 图的语法写错时 render() 抛出 PeleError，构建随之失败，而不是把报错渲染到页面上。
        // v-pre：图里的 {{ }} 不被 Vue 当成插值
        render: ({ source }) => {
          const result = render(source, { icons: resolveIcon })
          return `<div class="pele-diagram" v-pre>${sketch(result.svg)}</div>\n`
        },
      })
    },
  },
  // 包详情页（packages/[slug].md）的标题和描述取自路由参数，否则所有详情页同名
  transformPageData(pageData) {
    const detail = pageData.params?.pkg as { name: string; description?: string } | undefined
    if (!detail) return
    return { title: detail.name, description: detail.description ?? pageData.description }
  },
  themeConfig: {
    nav: NAV,
    sidebar: {
      '/guide/': GUIDE_SIDEBAR,
      '/reference/': REFERENCE_SIDEBAR,
      '/cli/': CLI_SIDEBAR,
      '/design/': DESIGN_SIDEBAR,
      '/contributing/': CONTRIBUTING_SIDEBAR,
    },
    search: {
      provider: 'local',
      options: {
        miniSearch: {
          options: {
            // 默认分词只按空格和标点切分，整句中文会成为一个词，搜不到句子中间的词，
            // 这里改用 Intl.Segmenter 按词切分。
            // 注意：VitePress 会把这个函数转成字符串传给浏览器，函数体内不能引用外部变量
            tokenize: (text: string) =>
              [...new Intl.Segmenter('zh-CN', { granularity: 'word' }).segment(text)]
                .filter((s) => s.isWordLike)
                .map((s) => s.segment),
          },
        },
        translations: {
          button: { buttonText: '搜索文档', buttonAriaLabel: '搜索文档' },
          modal: {
            displayDetails: '显示详细列表',
            resetButtonTitle: '清除查询条件',
            backButtonTitle: '关闭搜索',
            noResultsText: '没有找到相关结果',
            footer: {
              selectText: '选择',
              selectKeyAriaLabel: '回车',
              navigateText: '切换',
              navigateUpKeyAriaLabel: '上箭头',
              navigateDownKeyAriaLabel: '下箭头',
              closeText: '关闭',
              closeKeyAriaLabel: 'Esc',
            },
          },
        },
      },
    },
    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一篇', next: '下一篇' },
    lastUpdated: { text: '最后更新' },
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '菜单',
    darkModeSwitchLabel: '主题',
  },
})
