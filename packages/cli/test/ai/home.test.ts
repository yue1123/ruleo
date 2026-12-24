/** test/ai/ 下的用例碰不到真的家目录：这个文件故意不调 useHome()，守着 vitest.config.ts 里的 setupFiles */

import { it, expect } from 'vitest'
import { realpathSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'

it('没调 useHome() 的用例，家目录也在临时目录里', () => {
  const temporary = realpathSync(tmpdir())
  expect(
    homedir().startsWith(temporary),
    `家目录是 ${homedir()}：在 vitest.config.ts 的 setupFiles 里留着 test/ai/setup.ts，它把 test/ai/ 的 HOME 指到临时目录，漏了 useHome() 的用例才不会写到真的 ~/.ruleo/ai/ 和各工具的配置。`,
  ).toBe(true)
})
