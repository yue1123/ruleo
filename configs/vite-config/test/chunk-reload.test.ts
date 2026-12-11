/**
 * chunkReload：构建产物的 index.html 里注入了脚本；脚本本身在 vm 里用假的 window / sessionStorage / location 运行。
 */

import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { vi, it, expect, describe } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'

import { conventions } from '../src/index.ts'
import { buildIn, pluginNames, createProject } from './helpers.ts'
import {
  RELOAD_INTERVAL,
  CHUNK_RELOAD_KEY,
  CHUNK_RELOAD_SCRIPT,
} from '../src/features/chunk-reload/script.ts'

const SCRIPT_TAG = `<script>${CHUNK_RELOAD_SCRIPT}</script>`

const CSP_META = `<meta http-equiv="Content-Security-Policy" content="script-src 'self'" />`

const PROJECT_FILES = {
  'index.html': `<!doctype html>\n<html>\n  <head>\n    <meta charset="UTF-8" />\n    ${CSP_META}\n    <title>app</title>\n  </head>\n  <body>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`,
  'src/style.css': 'body { color: red }\n',
  'src/page.ts': 'export const page = "page"\n',
  'src/main.ts':
    "import './style.css'\n\nvoid import('./page').then(({ page }) => { console.log(page) })\n",
}

/** 真实构建一次，返回项目根目录和产物的 index.html */
async function build(
  options: Parameters<typeof conventions>[0],
  extra: Parameters<typeof buildIn>[2] = {},
): Promise<{ root: string; html: string }> {
  const root = createProject(PROJECT_FILES)
  await buildIn(root, conventions(options), extra)
  return { root, html: readFileSync(path.join(root, 'dist/index.html'), 'utf8') }
}

describe('注入', () => {
  it('默认：在 meta charset 和 CSP meta 之后，在 Vite 注入的样式表和入口脚本之前', async () => {
    const { html } = await build({})
    const at = html.indexOf(SCRIPT_TAG)
    expect(at).toBeGreaterThan(html.indexOf(CSP_META))
    expect(at).toBeLessThan(html.indexOf('rel="stylesheet"'))
    expect(at).toBeLessThan(html.indexOf('type="module"'))
  })

  it('开启 legacy、配了 html.cspNonce：脚本带 nonce、在入口之前，SystemJS 产物也派发 vite:preloadError', async () => {
    const { root, html } = await build({ legacy: true }, { html: { cspNonce: 'abc' } })
    const tag = `<script nonce="abc">${CHUNK_RELOAD_SCRIPT}</script>`
    expect(html).toContain(tag)
    expect(html.indexOf(tag)).toBeLessThan(html.indexOf('type="module"'))
    const directory = path.join(root, 'dist/assets')
    const entry = readdirSync(directory).find((file) => /^index-legacy-.*\.js$/.test(file))
    expect(entry).toBeDefined()
    expect(readFileSync(path.join(directory, entry ?? ''), 'utf8')).toContain('vite:preloadError')
  })

  it('只在 build 时加插件；chunkReload: false 时不加', async () => {
    const root = createProject()
    expect(await pluginNames(root, conventions(), 'build')).toContain('ruleo:chunk-reload')
    expect(await pluginNames(root, conventions(), 'serve')).not.toContain('ruleo:chunk-reload')
    expect(await pluginNames(root, conventions({ chunkReload: false }), 'build')).not.toContain(
      'ruleo:chunk-reload',
    )
  })

  it('只接受 true / false', () => {
    // @ts-expect-error chunkReload 只接受布尔值
    expect(() => conventions({ chunkReload: {} })).toThrow(
      'conventions({ chunkReload }) 只接受 true / false',
    )
  })
})

type FakeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function createStorage(): FakeStorage {
  const map = new Map<string, string>()
  return {
    // eslint-disable-next-line unicorn/no-null -- 和 Storage 一样，没有记录时返回 null
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

function throwSecurityError(): never {
  throw new Error('SecurityError')
}

/** 打开一个页面：在 vm 里执行脚本，`clock.now` 控制 Date.now() */
function openPage(storage: FakeStorage = createStorage()) {
  const window = new EventTarget()
  const clock = { now: 1_000_000 }
  const reload = vi.fn()
  runInNewContext(CHUNK_RELOAD_SCRIPT, {
    window,
    sessionStorage: storage,
    location: { reload },
    Date: { now: () => clock.now },
  })
  return {
    clock,
    reload,
    storage,
    /** 模拟 Vite 的 preload helper：派发可取消的事件，返回事件看是否被 preventDefault */
    fail(): Event {
      const event = new Event('vite:preloadError', { cancelable: true })
      window.dispatchEvent(event)
      return event
    },
    load(): void {
      window.dispatchEvent(new Event('load'))
    },
  }
}

/** 第一次失败自动刷新，返回刷新打开的新页面 */
function openReloadedPage(): ReturnType<typeof openPage> {
  const storage = createStorage()
  openPage(storage).fail()
  return openPage(storage)
}

describe('脚本行为', () => {
  it('首次失败：留下标记、preventDefault、刷新', () => {
    const page = openPage()
    expect(page.fail().defaultPrevented).toBe(true)
    expect(page.reload).toHaveBeenCalledOnce()
    expect(page.storage.getItem(CHUNK_RELOAD_KEY)).toBe('1')
  })

  it('已经在刷新时同一页面又失败（JS 和 CSS 都 404）：同样 preventDefault，只刷新一次', () => {
    const page = openPage()
    page.fail()
    expect(page.fail().defaultPrevented).toBe(true)
    expect(page.reload).toHaveBeenCalledOnce()
  })

  it('刷新打开的新页面一开始就删掉标记', () => {
    expect(openReloadedPage().storage.getItem(CHUNK_RELOAD_KEY)).toBeNull()
  })

  it('刷新打开的页面还没加载完就又失败：不刷新，不论过了多久（慢网络不会循环刷新）', () => {
    const page = openReloadedPage()
    page.clock.now += 60_000
    expect(page.fail().defaultPrevented).toBe(false)
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('刷新打开的页面加载完 10 秒内又失败：不刷新', () => {
    const page = openReloadedPage()
    page.load()
    page.clock.now += RELOAD_INTERVAL - 1
    expect(page.fail().defaultPrevented).toBe(false)
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('刷新打开的页面加载完超过 10 秒后又失败（期间又发了一版）：再刷新一次', () => {
    const page = openReloadedPage()
    page.load()
    page.clock.now += RELOAD_INTERVAL
    expect(page.fail().defaultPrevented).toBe(true)
    expect(page.reload).toHaveBeenCalledOnce()
  })

  it('之后用户自己刷新打开的页面：当作普通页面，失败就刷新', () => {
    const reloaded = openReloadedPage()
    const page = openPage(reloaded.storage)
    expect(page.fail().defaultPrevented).toBe(true)
    expect(page.reload).toHaveBeenCalledOnce()
  })

  it('sessionStorage 抛错时不刷新', () => {
    const page = openPage({
      getItem: throwSecurityError,
      setItem: throwSecurityError,
      removeItem: throwSecurityError,
    })
    expect(page.fail().defaultPrevented).toBe(false)
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('只有写入抛错（如存储已满）时也不刷新', () => {
    const page = openPage({ ...createStorage(), setItem: throwSecurityError })
    expect(page.fail().defaultPrevented).toBe(false)
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('只用 ES5 语法', () => {
    expect(CHUNK_RELOAD_SCRIPT).not.toMatch(/=>|`|\b(?:let|const|class)\b/)
  })
})
