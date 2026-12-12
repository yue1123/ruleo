import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/bin.ts', 'src/testing.ts'],
  format: 'esm',
  platform: 'node',
  dts: true,
  // --debug 时 bin.ts 打开 source map，堆栈指回源码
  sourcemap: true,
  outDir: 'dist',
})
