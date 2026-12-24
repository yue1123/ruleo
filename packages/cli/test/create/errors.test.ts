/**
 * create 的报错有两件事靠人记不住：新加的 code 要写进文档的报错表；报错和提示里不能写命令名
 * （`pnpm create @ruleo` 和 `pnpm ruleo create` 走的是同一份代码，写了哪个另一个都是错的）。
 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'

import { PACKAGE_ROOT } from '../helpers.ts'
import { compareStrings } from '../../src/index.ts'
import { CREATE_ERROR_CODES } from '../../src/plugins/create/errors.ts'

const REFERENCE = 'docs/reference/create.md'
const PLUGIN = 'src/plugins/create'

/** 文档里「报错」一节（到下一个二级标题为止）表格第一列的 code */
function documentedCodes(): string[] {
  const page = readFileSync(path.join(PACKAGE_ROOT, '../..', REFERENCE), 'utf8')
  const [, section = ''] = /^## 报错 \{#errors\}\n([\s\S]*?)(?=^## |$(?![\s\S]))/mu.exec(page) ?? []
  return Array.from(section.matchAll(/^\| `(CREATE_\w+)`/gmu), ([, code = '']) => code)
}

it(`每个 CREATE_* 的 code 都在 ${REFERENCE} 的报错表里，表里也没有多出来的`, () => {
  const inCode = CREATE_ERROR_CODES.map((code) => `CREATE_${code}`).toSorted(compareStrings)
  expect(
    documentedCodes().toSorted(compareStrings),
    `${REFERENCE} 的「报错」表和 ${PLUGIN}/errors.ts 的 CREATE_ERROR_CODES 对不上：` +
      '新加的 code 在表里加一行（code、报错的开头、原因和改法），删掉的 code 把那一行也删掉',
  ).toEqual(inCode)
})

it('报错和提示里不写命令名，只写参数', () => {
  const directory = path.join(PACKAGE_ROOT, PLUGIN)
  const found = readdirSync(directory)
    // upgrade.ts 是 upgrade-template 的：它只能经 ruleo 运行，`pnpm create @ruleo` 走不到，可以写命令名
    .filter((file) => file.endsWith('.ts') && file !== 'upgrade.ts')
    .flatMap((file) => {
      // 注释里可以写命令名；只去掉块注释和独占一行的行注释，够用了
      const code = readFileSync(path.join(directory, file), 'utf8')
        .replaceAll(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replaceAll(/[^\n]/gu, ''))
        .replaceAll(/^\s*\/\/.*$/gmu, '')
      return code
        .split('\n')
        .map((line, index) => ({ line: line.trim(), where: `${PLUGIN}/${file}:${index + 1}` }))
        .filter(({ line }) => /ruleo create|pnpm create|create-ruleo/u.test(line))
        .map(({ line, where }) => `${where}: ${line}`)
    })
  expect(
    found,
    '把这几处的命令名去掉，只写参数（「加上 --template <模板>」，不写「pnpm ruleo create … --template」）：' +
      '`pnpm create @ruleo` 和 `pnpm ruleo create` 看到的是同一句。写在行尾注释里的挪到上一行',
  ).toEqual([])
})
