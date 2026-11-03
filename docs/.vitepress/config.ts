import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'ruleo',
  description: '探索 AI 时代前端架构的实验项目：架构选型与原因',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    nav: [
      { text: '首页', link: '/' },
      { text: '架构决策', link: '/decisions/' },
    ],
    sidebar: {
      '/decisions/': [
        {
          text: '架构决策',
          items: [
            { text: '总览与写法', link: '/decisions/' },
            { text: 'Monorepo：pnpm + Turborepo', link: '/decisions/monorepo' },
            { text: 'TypeScript 配置', link: '/decisions/typescript' },
            { text: 'Lint：oxlint + ESLint 分工', link: '/decisions/lint' },
            { text: '应用分层与依赖约束', link: '/decisions/layering' },
            { text: '状态管理：TanStack Query + zustand', link: '/decisions/state' },
            { text: '文档站：VitePress', link: '/decisions/docs-site' },
          ],
        },
      ],
    },
    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一篇', next: '下一篇' },
    lastUpdated: { text: '最后更新' },
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '菜单',
    darkModeSwitchLabel: '主题',
  },
})
