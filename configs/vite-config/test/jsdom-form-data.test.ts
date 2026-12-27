/**
 * @ruleo/vite-config/jsdom-form-data：在临时项目的 jsdom 环境里真实运行 vitest。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { PKG_ROOT, runVitest, createProject } from './helpers.ts'

const TEST_FILE = `
async function roundTrip(body: FormData): Promise<FormData> {
  return await new Request('http://localhost/', { method: 'post', body }).formData()
}

it('文件名、类型、内容和文字字段都读得到', async () => {
  const body = new FormData()
  body.append('title', '文字')
  body.append('file', new File([new Uint8Array([0, 255, 13, 10])], '头像.png', { type: 'image/png' }))
  body.append('file', new Blob(['blob']))
  body.append('empty', new File([], 'empty.txt'))
  const parsed = await roundTrip(body)
  expect(parsed.get('title')).toBe('文字')
  const [file, blob] = parsed.getAll('file') as File[]
  expect(file).toBeInstanceOf(File)
  expect([file!.name, file!.type]).toEqual(['头像.png', 'image/png'])
  expect([...new Uint8Array(await file!.arrayBuffer())]).toEqual([0, 255, 13, 10])
  expect([blob!.name, await blob!.text()]).toEqual(['blob', 'blob'])
  expect((parsed.get('empty') as File).size).toBe(0)
})

it('不影响 jsdom 自己的用法', async () => {
  document.body.innerHTML = '<form><input name="a" value="1"></form>'
  expect([...new FormData(document.querySelector('form')!)]).toEqual([['a', '1']])

  const reader = new FileReader()
  const loaded = new Promise((resolve) => reader.addEventListener('load', resolve))
  reader.readAsDataURL(new File(['hi'], 'a.txt', { type: 'text/plain' }))
  await loaded
  expect(reader.result).toBe('data:text/plain;base64,aGk=')

  expect((new Blob([]) as File).name).toBeUndefined()
  const request = new Request('http://localhost/', { method: 'post', body: new Blob(['x']) })
  expect(await request.text()).toBe('x')
})

it('clone() 出来的请求（MSW 的 handler 拿到的）读出的文件，jsdom 的 FileReader 也能读', async () => {
  const body = new FormData()
  body.append('file', new File(['hi'], 'a.txt', { type: 'text/plain' }))
  const parsed = await new Request('http://localhost/', { method: 'post', body }).clone().formData()
  const reader = new FileReader()
  const loaded = new Promise((resolve) => reader.addEventListener('load', resolve))
  reader.readAsDataURL(parsed.get('file') as File)
  await loaded
  expect(reader.result).toBe('data:text/plain;base64,aGk=')
})
`

function run(setup: string, testFile = TEST_FILE): { status: number | null; output: string } {
  const root = createProject({
    'vite.config.ts': `import { defineConfig } from 'vite'
import { conventions } from '${path.join(PKG_ROOT, 'src/index.ts')}'

export default defineConfig({ plugins: [conventions()] })
`,
    'src/test-setup.ts': setup,
    'src/a.test.ts': testFile,
  })
  return runVitest(root)
}

const SETUP = `import '${path.join(PKG_ROOT, 'src/jsdom-form-data.ts')}'\n`

describe('jsdom-form-data', () => {
  it('引入后能上传 FormData、读出文件，jsdom 自己的用法不受影响', () => {
    const { status, output } = run(SETUP)
    expect(output).toContain('3 passed')
    expect(status).toBe(0)
  })

  it('不是 jsdom 环境时什么都不做', () => {
    const { status, output } = run(
      SETUP,
      `// @vitest-environment node\n${TEST_FILE.split("it('不影响", 1)[0]}`,
    )
    expect(output).toContain('1 passed')
    expect(status).toBe(0)
  })

  it('对照：不引入时读不出文件（这条失败说明上游修好了，删掉 src/jsdom-form-data.ts）', () => {
    const { status, output } = run('')
    // 分开断言：带颜色输出时两段中间有控制字符
    expect(output).toContain('1 failed')
    expect(output).toContain('1 passed')
    expect(status).not.toBe(0)
  })
})
