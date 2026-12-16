/** 状态文件：前台的命令和后台的检查会同时读写 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { mkdirSync, readdirSync } from 'node:fs'

import { useHome, failureOf } from '../helpers.ts'
import { readState, readLatest, updateState, recordLatest } from '../../src/core/updates/state.ts'

const home = useHome()
const directory = (): string => path.join(home.current, '.ruleo/update')

it('写的同时读：读到的总是完整的内容，不会是空的；不留下临时文件', async () => {
  await updateState({ seen: '1.2.0' })
  const progress = { isWriting: true }
  const write = async (): Promise<void> => {
    for (let index = 0; index < 300; index += 1) {
      await updateState({ checkedAt: String(index) })
    }
    progress.isWriting = false
  }
  const read = async (): Promise<(string | undefined)[]> => {
    const seen: (string | undefined)[] = []
    while (progress.isWriting) {
      const state = await readState()
      seen.push(state.seen)
    }
    return seen
  }
  const [, ...reads] = await Promise.all([write(), read(), read(), read()])
  expect(new Set(reads.flat())).toEqual(new Set(['1.2.0']))
  expect(readdirSync(directory())).toEqual(['state.json'])
})

it('前台和后台同时写：谁都不盖掉对方写的', async () => {
  for (let index = 0; index < 100; index += 1) {
    const version = `1.3.${String(index)}`
    await Promise.all([updateState({ seen: version }), recordLatest(version)])
    await expect(readState()).resolves.toEqual({ seen: version })
    await expect(readLatest()).resolves.toBe(version)
  }
})

it('写失败：报错，不留下临时文件', async () => {
  // 目标位置是个非空目录，改不了名
  mkdirSync(path.join(directory(), 'state.json/occupied'), { recursive: true })
  await expect(failureOf(updateState({ seen: '1.2.0' }))).resolves.toBeInstanceOf(Error)
  expect(readdirSync(directory())).toEqual(['state.json'])
})
