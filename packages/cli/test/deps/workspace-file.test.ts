/** 改 pnpm-workspace.yaml 的 catalog：只动要改的那一处，注释、引号、空行都留着 */

import { it, expect, describe } from 'vitest'

import { setCatalogEntry } from '../../src/plugins/deps/workspace-file.ts'

function set(source: string, name: string, range: string, catalog = 'default'): string {
  return setCatalogEntry(source, { catalog, name, range })
}

const SOURCE = `# 顶部注释
packages:
  - 'a' # 行尾注释

catalog:
  # 讲 eslint 的
  eslint: ^10.0.0 # 为什么是 10
  # 讲 vue 的
  vue: "^3.4.0"

# 讲 catalogs 的
catalogs:
  old:
    vue: ^2.7.0
`

describe('改已有的条目', () => {
  it('只换版本，引号的写法不要求保留，其余一个字不动', () => {
    expect(set(SOURCE, 'eslint', '^10.1.0')).toBe(SOURCE.replace('^10.0.0', '^10.1.0'))
    expect(set(SOURCE, 'vue', '^3.5.0')).toBe(SOURCE.replace('"^3.4.0"', '^3.5.0'))
  })

  it('写了名字的 catalog 只改那一个', () => {
    expect(set(SOURCE, 'vue', '^2.7.16', 'old')).toBe(SOURCE.replace('^2.7.0', '^2.7.16'))
  })
})

describe('加条目', () => {
  it('原来按名字排着序：插在对应的位置，注释还跟着原来的条目', () => {
    expect(set(SOURCE, 'pinia', '^3.0.0')).toBe(
      SOURCE.replace('# 为什么是 10\n', '# 为什么是 10\n  pinia: ^3.0.0\n'),
    )
    // 插在最前面：不能插到「讲 eslint 的」和 eslint 之间
    expect(set(SOURCE, 'axios', '^1.0.0')).toBe(
      SOURCE.replace('catalog:\n', 'catalog:\n  axios: ^1.0.0\n'),
    )
    expect(set(SOURCE, 'zod', '^4.0.0')).toBe(
      SOURCE.replace('"^3.4.0"\n', '"^3.4.0"\n  zod: ^4.0.0\n'),
    )
  })

  it('原来没排序：放最后，缩进和原来的一样', () => {
    expect(set('catalog:\n    vue: 1.0.0\n    axios: 1.0.0\n', 'pinia', '3.0.0')).toBe(
      'catalog:\n    vue: 1.0.0\n    axios: 1.0.0\n    pinia: 3.0.0\n',
    )
  })

  it('没有 catalog：加在文件最后', () => {
    expect(set("packages:\n  - 'a'\n", 'vue', '^3.5.0')).toBe(
      "packages:\n  - 'a'\n\ncatalog:\n  vue: ^3.5.0\n",
    )
    // 文件最后没有换行
    expect(set('packages: [a]', 'vue', '^3.5.0')).toBe('packages: [a]\n\ncatalog:\n  vue: ^3.5.0\n')
  })

  it('写了 catalog: 但是空的', () => {
    expect(set('catalog:\npackages: [a]\n', 'vue', '^3.5.0')).toBe(
      'catalog:\n  vue: ^3.5.0\npackages: [a]\n',
    )
  })

  it('默认的 catalog 写成 catalogs.default 时加在那里：两种写法不能同时有', () => {
    expect(set('catalogs:\n  default:\n    a: 1.0.0\n', 'vue', '^3.5.0')).toBe(
      'catalogs:\n  default:\n    a: 1.0.0\n    vue: ^3.5.0\n',
    )
  })

  it('要加引号的加引号：@ 开头的名字、会被读成数字的版本', () => {
    const source = set(set('catalog:\n  a: 1.0.0\n', '@vue/shared', '^3.5.0'), 'ms', '2')
    expect(source).toBe("catalog:\n  '@vue/shared': ^3.5.0\n  a: 1.0.0\n  ms: '2'\n")
  })

  it('Windows 的换行照旧', () => {
    expect(set('catalog:\r\n  a: 1.0.0\r\n', 'vue', '^3.5.0')).toBe(
      'catalog:\r\n  a: 1.0.0\r\n  vue: ^3.5.0\r\n',
    )
  })

  it('写在一行的花括号里、不是合法的 YAML：报错，不猜', () => {
    expect(() => set('catalog: { a: 1.0.0 }\n', 'vue', '^3.5.0')).toThrow('写在了一行的花括号里')
    expect(() => set('catalog:\n  a: "1\n', 'vue', '^3.5.0')).toThrow('pnpm-workspace.yaml')
  })
})
