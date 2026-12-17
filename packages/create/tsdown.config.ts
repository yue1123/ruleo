import { defineConfig } from 'tsdown'

// @ruleo/cli 是 dependencies，tsdown 默认不打进来：ruleo 的 bin 要从它自己的位置运行（编译缓存、后台检查更新都按那个路径）
export default defineConfig({
  entry: ['src/bin.ts'],
  format: 'esm',
  platform: 'node',
  outDir: 'dist',
})
