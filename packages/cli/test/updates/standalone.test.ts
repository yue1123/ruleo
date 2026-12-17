/**
 * self-update、changelog 不依赖项目配置：全局的 ruleo 太旧、读不懂项目的 ruleo.config.ts 时，正要靠它们升级。
 */

import { it, expect } from 'vitest'

import { runCli } from '../../src/testing.ts'
import { project, useHome } from '../helpers.ts'

useHome()

it('项目的 ruleo.config.ts 读不了时，changelog 警告一句照常执行', async () => {
  const cwd = project({
    'package.json': { name: 'team', private: true },
    // 用了这个 ruleo 还不认识的写法
    'ruleo.config.ts': 'export default { newField: true }\n',
  })
  const { exitCode, stderr } = await runCli(['changelog'], { cwd })
  expect(exitCode, stderr).toBe(0)
  expect(stderr).toMatch(
    /^警告：changelog 不依赖项目配置，这次跳过它照常执行；别的命令要先处理好：把 /u,
  )
})
