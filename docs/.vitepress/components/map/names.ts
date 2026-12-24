/** 节点对外显示的名字：详情面板和搜索用同一份，看得到的名字才搜得到 */

import type { NodeView } from './types'

/** 创建项目的包和命令都叫 create，命令写全名才分得清 */
export function fullName(node: NodeView): string {
  return node.shape === 'command' ? `ruleo ${node.label}` : node.label
}
