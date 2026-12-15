/**
 * 模板变量的大小写变换：`name.pascal`、`.camel`、`.kebab`、`.constant`。
 * 自己断词而不用 es-toolkit：它把连续的数字当成单独的词，i18n 会变成 i-18-n，和没经过变换的目录名对不上。
 * 这里数字留在它前面的词里，已经是 kebab-case 的名字经过 `.kebab` 不变。
 */

/** 按标点、空格和大小写的变化断词，都转成小写：`HTTPRequest` → http、request，`oauth2API` → oauth2、api */
function words(text: string): string[] {
  return text
    .replaceAll(/(\p{Ll}\d*)(\p{Lu})/gu, '$1 $2')
    .replaceAll(/([\p{Lu}\d])(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== '')
    .map((word) => word.toLowerCase())
}

function capitalize(word: string): string {
  const [first = '', ...rest] = word
  return first.toUpperCase() + rest.join('')
}

/** Map 而不是对象：`.constructor` 这样的写法不会找到原型上的东西 */
export const TRANSFORMS: ReadonlyMap<string, (text: string) => string> = new Map([
  [
    'pascal',
    (text: string) =>
      words(text)
        .map((word) => capitalize(word))
        .join(''),
  ],
  [
    'camel',
    (text: string) =>
      words(text)
        .map((word, index) => (index === 0 ? word : capitalize(word)))
        .join(''),
  ],
  ['kebab', (text: string) => words(text).join('-')],
  ['constant', (text: string) => words(text).join('_').toUpperCase()],
])
