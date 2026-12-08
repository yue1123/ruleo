import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig(
  { tsconfigRootDir: import.meta.dirname, vue: true },
  {
    // 无障碍规则看不到组件内部：PackageName 渲染的是包名文字，告诉规则它算标题和链接的内容
    files: ['**/*.vue'],
    rules: {
      'vuejs-accessibility/anchor-has-content': [
        'error',
        { components: ['RouterLink'], accessibleChildren: ['PackageName'] },
      ],
      'vuejs-accessibility/heading-has-content': ['error', { accessibleChildren: ['PackageName'] }],
    },
  },
)
