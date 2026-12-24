/**
 * vitest 的 setupFiles：每个测试文件开始之前运行，只管 test/ai/ 下的。
 * 那里的用例读写家目录（~/.ruleo/ai/、各工具的配置）：先把家目录指到临时目录，哪个用例漏了 useHome()，
 * 写到的也不是这台机器上真的家目录。useHome() 照常给每个用例换新的，用完回到这里设的这一个。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { expect, afterAll } from 'vitest'
import { rmSync, mkdtempSync, realpathSync } from 'node:fs'

const AI_TESTS = `${path.sep}test${path.sep}ai${path.sep}`

if (expect.getState().testPath?.includes(AI_TESTS) === true) {
  const created = mkdtempSync(path.join(tmpdir(), 'ruleo-cli-home-'))
  // macOS 的临时目录是软链接：用真实路径
  const home = realpathSync(created)
  // 直接赋值，不用 vi.stubEnv：useHome() 的 vi.unstubAllEnvs() 会把 stub 过的变量还原成真的家目录
  process.env.HOME = home
  // Windows 上 os.homedir() 看的是它
  process.env.USERPROFILE = home
  afterAll(() => {
    rmSync(home, { recursive: true, force: true })
  })
}
