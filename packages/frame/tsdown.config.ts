import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  // 在浏览器里运行，不依赖 Node
  platform: 'neutral',
  dts: true,
  outDir: 'dist',
})
