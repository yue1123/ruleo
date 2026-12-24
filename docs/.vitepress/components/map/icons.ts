/** 节点图标的图形和颜色。名字在 types.ts 的 IconName，哪个节点用哪个写在 .vitepress/map/nodes.ts */

import type { Component } from 'vue'

import IconFile from '~icons/tabler/file'
import IconRobot from '~icons/tabler/robot'
import IconMovie from '~icons/tabler/movie'
import IconJson from '~icons/tabler/braces'
import IconNpm from '~icons/simple-icons/npm'
import IconGit from '~icons/simple-icons/git'
import IconFolder from '~icons/tabler/folder'
import IconOxc from '~icons/simple-icons/oxc'
import IconLayers from '~icons/tabler/stack-2'
import IconKnip from '~icons/simple-icons/knip'
import IconPnpm from '~icons/simple-icons/pnpm'
import IconVite from '~icons/simple-icons/vite'
import IconSitemap from '~icons/tabler/sitemap'
import IconSparkles from '~icons/tabler/sparkles'
import IconLanguage from '~icons/tabler/language'
import IconReact from '~icons/simple-icons/react'
import IconVue from '~icons/simple-icons/vuedotjs'
import IconESLint from '~icons/simple-icons/eslint'
import IconVscode from '~icons/tabler/brand-vscode'
import IconHtml from '~icons/tabler/file-type-html'
import IconNode from '~icons/simple-icons/nodedotjs'
import IconSettings from '~icons/tabler/adjustments'
import IconFolderPlus from '~icons/tabler/folder-plus'
import IconFolderCode from '~icons/tabler/folder-code'
import IconLefthook from '~icons/simple-icons/lefthook'
import IconPrettier from '~icons/simple-icons/prettier'
import IconStylelint from '~icons/simple-icons/stylelint'
import IconTailwind from '~icons/simple-icons/tailwindcss'
import IconTypeScript from '~icons/simple-icons/typescript'

import type { IconName } from './types'

interface NodeIcon {
  component: Component
  /** 品牌色，太浅的调深到白底上看得清；不写时跟着分支的颜色 */
  color?: string
}

export const NODE_ICONS: Record<IconName, NodeIcon> = {
  // 工具
  typescript: { component: IconTypeScript, color: '#3178c6' },
  eslint: { component: IconESLint, color: '#4b32c3' },
  // 品牌色就是近黑色，跟着文字走，深色下才看得见
  stylelint: { component: IconStylelint, color: 'var(--vp-c-text-1)' },
  vite: { component: IconVite, color: '#8b5cf6' },
  lefthook: { component: IconLefthook, color: '#e5261f' },
  prettier: { component: IconPrettier, color: '#bd7b00' },
  knip: { component: IconKnip, color: '#dd5f0a' },
  npm: { component: IconNpm, color: '#cb3837' },
  pnpm: { component: IconPnpm, color: '#d9730d' },
  git: { component: IconGit, color: '#e2492d' },
  tailwind: { component: IconTailwind, color: '#0891b2' },
  vue: { component: IconVue, color: '#2f9e6e' },
  react: { component: IconReact, color: '#0a8fb3' },
  oxc: { component: IconOxc, color: '#0a8a8a' },
  node: { component: IconNode, color: '#3f8f35' },
  vscode: { component: IconVscode, color: '#0078d4' },
  html: { component: IconHtml, color: '#d9481c' },
  json: { component: IconJson, color: '#9a6700' },
  // 没有品牌图标的，用含义接近的图形
  file: { component: IconFile },
  settings: { component: IconSettings },
  folder: { component: IconFolder },
  'folder-code': { component: IconFolderCode },
  'folder-plus': { component: IconFolderPlus },
  layers: { component: IconLayers },
  dependencies: { component: IconSitemap },
  language: { component: IconLanguage },
  robot: { component: IconRobot },
  animation: { component: IconMovie },
  sparkles: { component: IconSparkles },
}
