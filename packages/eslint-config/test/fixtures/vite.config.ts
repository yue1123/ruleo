// 应当零报错：*.config.* 允许 export default，且有 Node 全局变量（process）
const config = { root: process.cwd() }

export default config
