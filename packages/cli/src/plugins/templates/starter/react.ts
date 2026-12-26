/** 骨架里的 templates/react-app/：Vite + React Router，src/pages/ 下的 index.tsx 自动成为页面 */

/* eslint-disable unicorn/no-incorrect-template-string-interpolation -- 模板字符串里是 JSX，{变量} 是它的写法，不是漏了 $ 的插值 */

export const reactFiles = {
  'package.json': `{
  "scripts": {
    "build": "pnpm typecheck && vite build",
    "typecheck": "tsc"
  },
  "dependencies": {
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-router": "^8.5.4"
  },
  "devDependencies": {
    "@testing-library/dom": "^10.4.2",
    "@testing-library/react": "^16.3.3",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.2.1"
  }
}
`,
  'index.html': `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
  'vite.config.ts': `/// <reference types="vitest/config" />

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', globals: true },
})
`,
  'tsconfig.json': `{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "types": ["vite/client", "vitest/globals"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src", "vite.config.ts"]
}
`,
  'src/main.tsx': `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'

import { router } from './router'

const root = document.querySelector('#root')
if (root === null) throw new Error('index.html 里没有 #root')

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
`,
  'src/router.ts': String.raw`// 路由按 src/pages/ 的目录生成，新增页面不用改这个文件：
//   pages/index.tsx              → /
//   pages/users/index.tsx        → /users
//   pages/users/[id]/index.tsx   → /users/:id
// 页面文件导出名为 Component 的组件，React Router 按这个名字取

import type { ComponentType } from 'react'

import { createBrowserRouter } from 'react-router'

const pages = import.meta.glob<{ Component: ComponentType }>('./pages/**/index.tsx')

const routes = Object.entries(pages).map(([file, load]) => ({
  path: toPath(file),
  lazy: load,
  // 首次打开时页面代码还没下载完，这时显示的内容；不写时控制台有警告
  HydrateFallback: () => null,
}))

function toPath(file: string): string {
  const directory = file.slice('./pages'.length, -'/index.tsx'.length)
  return directory.replaceAll(/\[(\w+)\]/g, ':$1') || '/'
}

export const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })
`,
  'src/pages/index.tsx': `export function Component() {
  return (
    <main>
      <h1>首页</h1>
    </main>
  )
}
`,
  'src/pages/__tests__/index.test.tsx': `import { render, screen } from '@testing-library/react'

import { Component as HomePage } from '../index'

it('显示标题', () => {
  render(<HomePage />)
  expect(screen.getByRole('heading').textContent).toBe('首页')
})
`,
}
