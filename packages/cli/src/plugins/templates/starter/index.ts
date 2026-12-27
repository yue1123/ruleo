/**
 * `templates init` 写出的模板仓库：两份清单、一个共用的层、Vue 和 React 的项目模板、三个生成器。
 *
 * - 写成字符串、不放成真的文件：发布时跟着打包，`.gitignore` 也不会被 npm 丢掉，本仓库的 lint、Knip 也不会来查它
 * - 只放最少的内容，依赖都来自 npm 官方源：别的团队拿来就能用，不要求装 @ruleo/* 的共享配置
 * - 生成的页面要不改已有文件就能打开（generate 只新建文件），所以两个模板都按目录自动收集路由
 *
 * 改了内容要实际装依赖、跑测试、类型检查、构建一遍，测试只检查生成的文件。依赖版本和 playground/ 保持一致（有用例）
 */

import { vueFiles } from './vue.ts'
import { readme } from './readme.ts'
import { reactFiles } from './react.ts'
import { GENERATORS, generatorFiles } from './generators.ts'

export const TEMPLATES = {
  'vue-app': {
    description: 'Vue 应用（Vite + Vue Router）',
    layers: ['base'],
    // 生成以后归项目，改过就不再随模板升级
    starters: ['index.html', 'src/App.vue', 'src/main.ts', 'src/pages'],
  },
  'react-app': {
    description: 'React 应用（Vite + React Router）',
    layers: ['base'],
    starters: ['index.html', 'src/main.tsx', 'src/pages'],
  },
}

const BASE_LAYER = {
  '.gitignore': `node_modules
dist
coverage
*.log
.DS_Store
.env*.local
`,
  // 根目录 package.json 的 name 在创建时换成项目名
  'package.json': json({
    name: 'placeholder',
    version: '0.0.0',
    private: true,
    type: 'module',
    scripts: { dev: 'vite', preview: 'vite preview', test: 'vitest run' },
    devDependencies: {
      jsdom: '^30.1.3',
      typescript: '~6.0.3',
      vite: '^8.3.5',
      vitest: '^5.0.5',
    },
  }),
}

/** 模板仓库里有哪些文件，键是相对它根目录的路径，用 / 分隔 */
export function starterFiles(repositoryName: string): Map<string, string> {
  return new Map([
    ['README.md', readme(repositoryName)],
    ['.gitignore', 'node_modules\n.DS_Store\n'],
    ['templates.json', json({ schemaVersion: 1, templates: TEMPLATES })],
    ['generators.json', json({ schemaVersion: 1, generators: GENERATORS })],
    ...under('layers/base', BASE_LAYER),
    ...under('templates/vue-app', vueFiles),
    ...under('templates/react-app', reactFiles),
    ...under('generators', generatorFiles),
  ])
}

function under(directory: string, files: Record<string, string>): [string, string][] {
  return Object.entries(files).map(([file, content]) => [`${directory}/${file}`, content])
}

function json(value: unknown): string {
  return `${JSON.stringify(value, undefined, 2)}\n`
}
