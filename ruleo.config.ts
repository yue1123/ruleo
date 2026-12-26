/** ruleo 的配置：`pnpm ruleo run` 列表里各包特有的脚本说明（写法见 docs/cli/reference.md#script-descriptions） */

import { defineConfig } from '@ruleo/cli'

export default defineConfig({
  scriptInfo: {
    // 常见的脚本名由 ruleo 内置说明，这里只写某个包特有的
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
