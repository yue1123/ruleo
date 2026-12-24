import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/jsdom-form-data.ts'],
  format: 'esm',
  platform: 'node',
  dts: true,
  outDir: 'dist',
  // 运行时要用的包都放 dependencies / peerDependencies，产物只引用、不打包。
  // 放进 devDependencies 的包 tsdown 会悄悄打进产物（babel、压缩库这样的重依赖也是），这里让构建直接失败
  deps: { onlyBundle: [] },
})
