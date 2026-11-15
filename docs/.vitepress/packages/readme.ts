/**
 * 把包的 README 渲染成 HTML（构建时），供详情页 v-html 插入。
 *
 * - 不用 VitePress 的 createMarkdownRenderer：它是全局单例，在 paths.ts 里调用会改动整站的渲染器
 * - 代码块用 shiki 高亮，输出与 VitePress 相同的结构（`div.language-xx > button.copy + span.lang + pre.vp-code`），
 *   默认主题的代码块样式和复制按钮直接生效
 * - 关闭原始 HTML：README 里的 HTML 作为文本显示，不会在文档站里执行脚本
 * - 相对链接 / 图片是相对包的源码目录写的，改写到仓库网页地址；没有仓库信息时去掉链接只留文字
 */

import type { Token, MarkdownIt as MarkdownRenderer } from 'markdown-it'
import type { BundledTheme, BundledLanguage, HighlighterGeneric } from 'shiki'

import markdownIt from 'markdown-it'
import { createHighlighter } from 'shiki'

const THEMES = { light: 'github-light', dark: 'github-dark' } as const
const LANGS: BundledLanguage[] = [
  'bash',
  'css',
  'diff',
  'html',
  'js',
  'json',
  'jsonc',
  'jsx',
  'md',
  'sh',
  'ts',
  'tsx',
  'vue',
  'yaml',
]

export interface RepositoryBase {
  /** 浏览仓库文件的地址前缀（仓库根目录），以 / 结尾 */
  blob: string
  /** 原始文件（图片）的地址前缀（仓库根目录），以 / 结尾 */
  raw: string
  /** 包在仓库中的子目录，以 / 结尾；在仓库根目录时为空 */
  directory: string
}

/** package.json 的 repository 字段 → 仓库网页地址（不支持的写法返回 undefined） */
export function repositoryWebUrl(repository: unknown): string | undefined {
  const raw =
    typeof repository === 'string'
      ? repository
      : typeof repository === 'object' && repository !== null && 'url' in repository
        ? String(repository.url)
        : undefined
  if (!raw) return undefined
  const url = raw
    .replace(/^git\+/, '')
    .replace(/^git@([^:]+):/, 'https://$1/')
    .replace(/^(?:git|ssh):\/\/(?:[^@/]+@)?/, 'https://')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')
  return /^https?:\/\//.test(url) ? url : undefined
}

/** 仓库地址 + 包所在子目录 → 相对链接的前缀；GitHub 与 GitLab 的路径格式不同 */
export function repositoryBase(repository: unknown): RepositoryBase | undefined {
  const web = repositoryWebUrl(repository)
  if (!web) return undefined
  const directory =
    typeof repository === 'object' && repository !== null && 'directory' in repository
      ? String(repository.directory).replaceAll(/^\.?\/+|\/+$/g, '')
      : ''
  const separator = new URL(web).hostname === 'github.com' ? '' : '-/'
  return {
    blob: `${web}/${separator}blob/HEAD/`,
    raw: `${web}/${separator}raw/HEAD/`,
    directory: directory ? `${directory}/` : '',
  }
}

/** 是否是需要改写的相对地址（不是绝对 URL、协议相对地址或页内锚点） */
function isRelative(href: string): boolean {
  return href !== '' && !/^(?:[a-z][\d+.a-z-]*:|\/\/|#)/i.test(href)
}

/** 改写一个相对地址；返回 undefined 表示没有仓库信息、应当去掉 */
export function resolveReadmeUrl(
  href: string,
  base: RepositoryBase | undefined,
  kind: 'link' | 'image',
): string | undefined {
  if (!isRelative(href)) return href
  if (!base) return undefined
  const root = kind === 'image' ? base.raw : base.blob
  // 以 / 开头的地址相对仓库根目录，其余相对包所在目录
  return href.startsWith('/')
    ? `${root}${href.slice(1)}`
    : new URL(href, root + base.directory).href
}

/** markdown-it 的 env：渲染时传入，供改写链接的规则读取 */
type ReadmeEnvironment = Record<string, unknown> & { base?: RepositoryBase }

function rewriteTokens(tokens: Token[], base: RepositoryBase | undefined): void {
  for (const token of tokens) {
    if (token.type === 'link_open') {
      const href = token.attrGet('href')
      if (href === null) continue
      const resolved = resolveReadmeUrl(String(href), base, 'link')
      if (resolved === undefined) {
        token.attrs = (token.attrs ?? []).filter(([name]) => name !== 'href')
      } else {
        token.attrSet('href', resolved)
        // 除页内锚点外都指向站外
        if (!resolved.startsWith('#')) {
          token.attrSet('target', '_blank')
          token.attrSet('rel', 'noreferrer')
        }
      }
    } else if (token.type === 'image') {
      const source = String(token.attrGet('src') ?? '')
      const resolved = resolveReadmeUrl(source, base, 'image')
      if (resolved === undefined) {
        // 图片地址无法还原：只显示替代文字
        token.type = 'text'
        token.tag = ''
        token.children = []
      } else {
        token.attrSet('src', resolved)
      }
    }
    if (token.children) rewriteTokens(token.children, base)
  }
}

type Highlighter = HighlighterGeneric<BundledLanguage, BundledTheme>

function createRenderer(highlighter: Highlighter): MarkdownRenderer {
  const loaded = new Set<string>(highlighter.getLoadedLanguages())
  const md = markdownIt({ html: false, linkify: true })
  // markdown-it 自带的转义会处理引号：语言名要放进 class 属性，只转义 < > & 会被 `x"onclick="…` 注入属性
  const { escapeHtml } = md.utils
  md.linkify.set({ fuzzyLink: false })

  md.core.ruler.after('inline', 'readme-links', (state) => {
    rewriteTokens(state.tokens, (state.env as ReadmeEnvironment).base)
  })

  md.renderer.rules.fence = (tokens, index) => {
    const token = tokens[index]
    if (!token) return ''
    const lang = token.info.trim().split(/\s+/, 1)[0]?.toLowerCase() || 'txt'
    const code = token.content.replace(/\n$/, '')
    const pre = loaded.has(lang)
      ? highlighter.codeToHtml(code, {
          lang,
          themes: THEMES,
          defaultColor: false,
          transformers: [
            {
              pre(node) {
                // 加上 VitePress 代码块的类名，套用默认主题的明暗配色
                node.properties.class = `${String(node.properties.class ?? '')} vp-code`.trim()
              },
            },
          ],
        })
      : `<pre class="shiki vp-code"><code>${escapeHtml(code)}</code></pre>`
    return `<div class="language-${escapeHtml(lang)} vp-adaptive-theme"><button title="复制代码" class="copy"></button><span class="lang">${escapeHtml(lang)}</span>${pre}</div>\n`
  }
  return md
}

async function createDefaultRenderer(): Promise<MarkdownRenderer> {
  return createRenderer(await createHighlighter({ themes: Object.values(THEMES), langs: LANGS }))
}

/** 渲染器只创建一次（加载 shiki 语法较慢） */
const memo: { renderer?: Promise<MarkdownRenderer> } = {}

/** 渲染 README；repository 是 package.json 的同名字段，用来改写相对链接 */
export async function renderReadme(markdown: string, repository: unknown): Promise<string> {
  memo.renderer ??= createDefaultRenderer()
  const md = await memo.renderer
  const environment: ReadmeEnvironment = { base: repositoryBase(repository) }
  return md.render(markdown, environment)
}
