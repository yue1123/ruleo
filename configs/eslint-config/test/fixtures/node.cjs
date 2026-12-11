// 应当零报错：.cjs 允许 require，且有 Node 全局变量（module、__dirname）
const path = require('node:path')

module.exports = { root: path.resolve(__dirname) }
