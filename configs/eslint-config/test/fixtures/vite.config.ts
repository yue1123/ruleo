// 应当零报错：*.config.* 允许 export default，且有 Node 全局变量（process）；
// define 里库定的编译期开关（前后两个下划线、全大写）不查命名
const config = {
  define: { __VUE_OPTIONS_API__: false, __VUE_I18N_LEGACY_API__: false },
  root: process.cwd(),
}

export default config
