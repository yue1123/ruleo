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
      { text: 'Lint 规则', link: '/rules/' },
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
            { text: 'Git hooks：lefthook', link: '/decisions/git-hooks' },
          ],
        },
      ],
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
