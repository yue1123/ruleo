/** 构建时数据：「地图」页的节点、关系和路线。内容和核对规则见 .vitepress/map/ */

import { defineLoader } from 'vitepress'

import type { MapData } from '../components/map/types.ts'

import { buildMap } from '../map/index.ts'

declare const data: MapData
export { data }

export default defineLoader({
  // 包的增减、依赖和 hooks 规则变化时，开发服务器重新生成
  watch: [
    '../../../package.json',
    '../../../{configs,packages}/*/package.json',
    '../../../configs/lefthook-config/lefthook.yml',
    // my-vue-app 的文件树和这一页的目录树核对
    '../../guide/project.md',
  ],
  load: buildMap,
})
