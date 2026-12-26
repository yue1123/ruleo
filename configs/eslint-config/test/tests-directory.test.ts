/** ruleo/tests-directory：样例（fixtures/src/utils/）之外的情况；顺带守着 __tests__ 的命名检查 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { createEslint, FIXTURES_DIR } from './helpers.ts'

async function messagesFor(file: string, rule: string): Promise<string[]> {
  const filePath = path.join(FIXTURES_DIR, file)
  const [result] = await createEslint(true).lintText('// 说明\n\nexport const one = 1\n', {
    filePath,
  })
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === rule)
    .map(({ line, message }) => `L${line} ${message}`)
}

describe('ruleo/tests-directory', () => {
  it('src/ 里平铺的测试报在第一条语句上，写明挪到哪', async () => {
    expect(await messagesFor('src/api/http.test.ts', 'ruleo/tests-directory')).toEqual([
      'L3 把 http.test.ts 挪到旁边的 __tests__/http.test.ts：src/ 里的测试不和源文件平铺在一起。挪完把里面的 ./ 导入改成 ../',
    ])
  })

  it.each([
    'src/api/__tests__/http.test.ts',
    'src/api/__tests__/errors/http.test.ts',
    'test/http.test.ts',
    'src/api/http.ts',
  ])('%s 不报', async (file) => {
    expect(await messagesFor(file, 'ruleo/tests-directory')).toEqual([])
  })
})

describe('unicorn/filename-case 只放行 __tests__ 这个目录名', () => {
  it.each([
    ['src/api/__tests__/http.test.ts', 0],
    ['src/api/__tests__/Bad_name.test.ts', 1],
    ['src/bad_directory/http.ts', 1],
  ])('%s：%i 处报错', async (file, count) => {
    expect(await messagesFor(file, 'unicorn/filename-case')).toHaveLength(count)
  })
})
