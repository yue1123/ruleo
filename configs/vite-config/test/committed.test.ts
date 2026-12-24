/**
 * 仓库里提交的生成结果和现在的生成器一致。生成的文件要直接通过使用方的 lint、依赖检查和类型检查，
 * 这些检查在别的包里跑（@ruleo/eslint-config 的样例、playground/vue），这里保证它们查的是现在会生成的内容。
 * 只读不写；读了本包以外的文件，所以列进了本包 turbo.json 的 test.inputs。
 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

import { conventions } from '../src/index.ts'
import { PKG_ROOT, resolveIn, createProject } from './helpers.ts'
import { collectImages } from '../src/features/i18n-images/scan.ts'
import { renderCss, renderModule } from '../src/features/i18n-images/render.ts'
import {
  renderDeclaration,
  committedEnvironmentFiles,
} from '../src/features/environment/declaration.ts'

const REPO_ROOT = path.join(PKG_ROOT, '../..')
const PLAYGROUND = path.join(REPO_ROOT, 'playground/vue')

/** 样例对应的 .env：属性名不合命名规则的变量、JSON 值里带下划线和连字符的键、带星号的多行注释 */
const SAMPLE_ENV = [
  '# 接口配置（JSON，键名跟后端一致）',
  '# * base_url：接口地址',
  '# * retry-times：重试次数',
  'VITE_API_CONFIG={"base_url":"/api","retry-times":3,"nested":{"page_size":20}}',
  '# 是否用 MSW 模拟接口（src/mocks/handlers.ts），只在开发环境生效',
  'VITE_ENABLE_MOCK=false',
  'VITE_Feature_x=true',
  '# 大小写混写的变量名',
  'VITE_apiUrl=/api',
  '',
].join('\n')

it('@ruleo/eslint-config 的样例 environment.d.ts 就是现在生成的内容', async () => {
  const file = 'configs/eslint-config/test/fixtures/src/environment.d.ts'
  const root = createProject({ '.env': SAMPLE_ENV })
  await resolveIn(root, conventions(), 'build')
  const generated = readFileSync(path.join(root, 'src/environment.d.ts'), 'utf8')
  const sample = readFileSync(path.join(REPO_ROOT, file), 'utf8')
  // 样例开头多几行说明，生成的内容从第一行（HEADER）开始
  const header = generated.slice(0, generated.indexOf('\n'))
  const start = Math.max(sample.indexOf(header), 0)
  expect(
    sample.slice(start),
    `生成的类型文件变了：把 ${file} 里开头说明之后的部分换成现在生成的内容（下面的 Expected），再跑 pnpm --filter @ruleo/eslint-config test 确认它能直接通过 lint`,
  ).toBe(generated)
})

const REGENERATE =
  '在 playground/vue 运行 pnpm build 重新生成并提交，再跑 pnpm --filter @ruleo/playground-vue lint 和 depcheck 确认生成的文件能直接通过检查'

it('playground/vue 提交的 environment.d.ts 就是现在生成的内容', () => {
  const generated = renderDeclaration(committedEnvironmentFiles(PLAYGROUND), ['VITE_'])
  expect(
    readFileSync(path.join(PLAYGROUND, 'src/environment.d.ts'), 'utf8'),
    `playground/vue/src/environment.d.ts 不是现在会生成的内容：${REGENERATE}`,
  ).toBe(generated)
})

it('playground/vue 提交的 i18n-images.css / .ts 就是现在生成的内容', () => {
  const directory = 'src/assets/i18n'
  const set = collectImages(path.join(PLAYGROUND, directory), directory, undefined)
  if (set === undefined) throw new Error('playground/vue/src/assets/i18n 里没有图片')
  for (const [name, render] of [
    ['src/i18n-images.css', renderCss],
    ['src/i18n-images.ts', renderModule],
  ] as const) {
    const file = path.join(PLAYGROUND, name)
    expect(
      readFileSync(file, 'utf8'),
      `playground/vue/${name} 不是现在会生成的内容：${REGENERATE}`,
    ).toBe(render(set, file, directory))
  }
})
