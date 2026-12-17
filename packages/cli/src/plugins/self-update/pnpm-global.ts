/**
 * 正在运行的 ruleo 是不是 pnpm 全局安装的那一份：只有它能用 `pnpm add --global` 更新。
 * 全局目录的布局随 pnpm 的版本变，所以按 pnpm 给出的位置比，不自己拼路径（pnpm 10、11、12 实测都给得出）。
 * 问不出来也算不是：宁可让使用者自己更新，也不要另装一份再说更新好了。
 */

import path from 'node:path'
import { homedir } from 'node:os'
import { promisify } from 'node:util'
import { realpathSync } from 'node:fs'
import { execFile } from 'node:child_process'

import type { Context } from '../../index.ts'

/**
 * 从家目录起，和 self-update 运行 `pnpm add --global` 时是同一个 pnpm。
 * 入口是 dist/bin.mjs，上两级是包目录（Node 给的入口路径已经解析过软链接）
 */
export async function isPnpmGlobal(
  name: string,
  { self, env, signal }: Pick<Context, 'env' | 'self' | 'signal'>,
): Promise<boolean> {
  const directory = path.dirname(path.dirname(self.script))
  try {
    const { stdout } = await promisify(execFile)(
      'pnpm',
      ['ls', '--global', '--json', '--depth', '0', name],
      // Windows 上 pnpm 是 .cmd，要经 shell 才起得来；参数都是固定的和包名，不会被 shell 解释
      { cwd: homedir(), env, signal, timeout: 30_000, shell: process.platform === 'win32' },
    )
    // 形状和想的不一样时会抛错，和问不出来一样处理
    const projects = JSON.parse(stdout) as { dependencies?: Record<string, { path: string }> }[]
    return projects.some(({ dependencies }) => {
      const location = dependencies?.[name]?.path
      return location !== undefined && realpathSync(location) === directory
    })
  } catch {
    return false
  }
}
