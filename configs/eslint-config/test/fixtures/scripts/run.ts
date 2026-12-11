// 由 Node 直接运行的文件（scripts/）：相对导入要写明后缀，Node 的 ESM 不会补全
import '../node.cjs'
// expect: import/extensions
import './tool'
