/** ruleo 的配置：`pnpm ruleo run` 列表里的脚本说明（写法见 docs/reference/ruleo.md#script-descriptions） */

import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  scriptInfo: {
    // 通用的：每个包里叫这个名字的脚本都用它
    common: {
      build: '构建',
      depcheck: '依赖检查：分层方向、循环依赖、依赖卫生',
      dev: '启动开发服务器',
      'docs:dev': '启动文档站',
      lint: '代码检查（oxlint + ESLint），只检查不修改',
      'lint:fix': '自动修复 lint 问题',
      prepack: '发布前构建（pnpm publish 时自动运行）',
      preview: '预览构建结果',
      test: '运行测试',
      typecheck: '类型检查',
    },
    // 针对某一个包：覆盖通用的
    packages: {
      '.': {
        'docs:build': '构建文档站',
        format: '用 Prettier 格式化全部文件',
        knip: '找没人用的文件、导出和依赖',
        'lint:inspect': '在浏览器里查看 ESLint 实际执行的规则',
        'lint:inspect:all': '在浏览器里查看完整的 ESLint 规则集（不分 oxlint）',
        prepare: '安装 Git hooks（pnpm install 后自动运行）',
        'turbo:check': '检查 turbo.json 里有没有可疑的配置',
        'turbo:discover': '报告哪些脚本该进 turbo、怎么配',
        verify: '改完代码必跑：并行跑全部检查，只输出错误',
      },
      '@ruleo/docs': { build: '构建文档站', preview: '预览构建好的文档站' },
      '@ruleo/eslint-config': { typegen: '升级或新增插件后，重新生成规则选项的类型' },
      '@ruleo/playground-react': { dev: '启动 React 试用应用' },
      '@ruleo/playground-vue': { dev: '启动 Vue 试用应用' },
    },
  },
})
