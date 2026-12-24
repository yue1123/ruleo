/**
 * 跑测试时检查提交的 route-map.d.ts 有没有过期。vue-router 没有「只比对、不写」的选项，
 * 所以让它把类型写到系统临时目录，再和提交的那份比较
 */

import type { Plugin } from 'vite'

import path from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { rmSync, readFileSync } from 'node:fs'

import type { FileRoutesOptions } from './options.ts'

import { PLUGIN_NAME } from './options.ts'
import { assertUpToDate } from '../../shared/files.ts'

/** 返回跑测试时要传给 vue-router 的 `dts`，和写完之后做比较的插件 */
export function checkRouteTypes(
  root: string,
  dts: NonNullable<FileRoutesOptions['dts']>,
  { experimental }: FileRoutesOptions,
): { dts: false | string; plugin?: Plugin } {
  // 参数解析器的类型按 dts 所在的目录写相对路径，换了目录内容就不一样，比较不了：只做到不改写
  if (dts === false || experimental?.paramParsers) return { dts: false }
  // 写成 true 时的位置是 vue-router 定的
  const file = path.resolve(root, dts === true ? 'typed-router.d.ts' : dts)
  // 目录由 vue-router 写文件时创建
  const directory = path.join(tmpdir(), `ruleo-route-map-${randomUUID()}`)
  const generated = path.join(directory, 'route-map.d.ts')
  return {
    dts: generated,
    plugin: {
      name: `${PLUGIN_NAME}:check`,
      // vue-router 在它的 buildStart 里写文件，sequential 会等它写完
      buildStart: {
        order: 'post',
        sequential: true,
        handler() {
          const content = readFileSync(generated, 'utf8')
          rmSync(directory, { recursive: true, force: true })
          assertUpToDate(file, content)
        },
      },
    },
  }
}
