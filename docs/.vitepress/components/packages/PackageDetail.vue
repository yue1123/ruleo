<script setup lang="ts">
import type { Component } from 'vue'

import IconLink from '~icons/tabler/link'
import IconBook from '~icons/tabler/book-2'
import { useData, withBase } from 'vitepress'
import IconGit from '~icons/tabler/brand-git'
import IconGitHub from '~icons/simple-icons/github'
import IconGitLab from '~icons/simple-icons/gitlab'
import IconArrowLeft from '~icons/tabler/arrow-left'
import IconPrompt from '~icons/tabler/chevron-right'
import { ref, watch, computed, onMounted } from 'vue'

import type { PackageDetail } from './types'

import { useCopy } from './copy'
import { formatSize } from './size'
import CopyIcon from './CopyIcon.vue'
import PackageName from './PackageName.vue'
import RelativeTime from './RelativeTime.vue'
import VersionsPanel from './VersionsPanel.vue'
import RegistrySetup from './RegistrySetup.vue'

const { params } = useData()

/** 由 packages/[slug].paths.ts 传入 */
const detail = computed(() => params.value?.pkg as PackageDetail)

const install = computed(() => `pnpm add ${detail.value.name}`)
const { copied, failed, copy } = useCopy()

const engines = computed(() => Object.entries(detail.value.engines))

/** 去掉协议和末尾的 /，侧栏里显示得短一些：https://github.com/a/b → github.com/a/b */
function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

/** 仓库链接前的图标按托管平台区分 */
const repositoryIcon = computed<Component>(() => {
  const host = detail.value.repositoryUrl ? new URL(detail.value.repositoryUrl).hostname : ''
  if (host === 'github.com') return IconGitHub
  if (host.includes('gitlab')) return IconGitLab
  return IconGit
})

/** 主页和仓库是同一个地址时不重复显示 */
const homepage = computed(() =>
  detail.value.homepage && detail.value.homepage !== detail.value.repositoryUrl
    ? detail.value.homepage
    : undefined,
)
const dependencyCount = computed(() =>
  detail.value.dependencies.reduce((total, group) => total + Object.keys(group.entries).length, 0),
)

type TabKey = 'readme' | 'dependencies' | 'versions'

const tabs = computed<{ key: TabKey; label: string; count?: number }[]>(() => [
  { key: 'readme', label: 'README' },
  { key: 'dependencies', label: '依赖', count: dependencyCount.value },
  { key: 'versions', label: '版本', count: detail.value.versions.length },
])

const tab = ref<TabKey>('readme')

const TAB_KEYS: readonly string[] = ['readme', 'dependencies', 'versions'] satisfies TabKey[]

function isTabKey(value: string | null): value is TabKey {
  return value !== null && TAB_KEYS.includes(value)
}

// 当前标签页记在 ?tab= 里，链接可以直接打开某个标签页（不用 #，避免和 README 里的标题锚点冲突）
onMounted(() => {
  const value = new URLSearchParams(location.search).get('tab')
  if (isTabKey(value)) tab.value = value
})

watch(tab, (value) => {
  const url = new URL(location.href)
  if (value === 'readme') url.searchParams.delete('tab')
  else url.searchParams.set('tab', value)
  history.replaceState(history.state, '', url)
})
</script>

<template>
  <a :href="withBase('/packages/')" class="back">
    <IconArrowLeft class="back-icon" aria-hidden="true" />
    <span>Packages</span>
  </a>

  <header class="header">
    <h1 class="title"><PackageName :name="detail.name" /></h1>
    <p class="marks">
      <span v-if="detail.hasTypes" class="mark" title="包含 TypeScript 类型声明">TS</span>
      <span v-for="format in detail.moduleFormats" :key="format" class="mark">{{ format }}</span>
    </p>
    <p v-if="detail.description" class="description">{{ detail.description }}</p>
    <p v-if="detail.deprecated" class="deprecated">这个版本已废弃：{{ detail.deprecated }}</p>
  </header>

  <div class="body">
    <div class="main">
      <div class="tabs" role="tablist" aria-label="包的内容">
        <button
          v-for="item in tabs"
          :id="`tab-${item.key}`"
          :key="item.key"
          type="button"
          role="tab"
          :aria-selected="tab === item.key"
          :aria-controls="`panel-${item.key}`"
          @click="tab = item.key"
        >
          {{ item.label
          }}<span v-if="item.count !== undefined" class="tab-count">{{ item.count }}</span>
        </button>
      </div>

      <!-- README 用 v-show：内容保留在构建出的 HTML 里，切换不重新渲染 -->
      <div v-show="tab === 'readme'" id="panel-readme" role="tabpanel" aria-labelledby="tab-readme">
        <!-- eslint-disable-next-line vue/no-v-html -- README 在构建时渲染，已关闭原始 HTML -->
        <article v-if="detail.readmeHtml" class="readme" v-html="detail.readmeHtml" />
        <p v-else class="empty">这个包没有 README。</p>
      </div>

      <div
        v-if="tab === 'dependencies'"
        id="panel-dependencies"
        role="tabpanel"
        aria-labelledby="tab-dependencies"
        class="panel"
      >
        <p v-if="detail.dependencies.length === 0" class="empty">这个包没有依赖。</p>
        <section v-for="group in detail.dependencies" :key="group.field" class="dependency-group">
          <h3>
            {{ group.field }} <span class="count">{{ Object.keys(group.entries).length }}</span>
          </h3>
          <ul class="dependency-list">
            <li v-for="(range, name) in group.entries" :key="name">
              <span>{{ name }}</span>
              <span class="range">{{ range }}</span>
            </li>
          </ul>
        </section>
      </div>

      <div
        v-if="tab === 'versions'"
        id="panel-versions"
        role="tabpanel"
        aria-labelledby="tab-versions"
        class="panel"
      >
        <VersionsPanel :versions="detail.versions" />
      </div>
    </div>

    <!-- 侧栏排版参考 npmjs.com：小号标签在上、数值在下，每项之间一条分隔线 -->
    <aside class="side">
      <section class="item">
        <h2>安装</h2>
        <button
          type="button"
          class="install"
          title="复制安装命令"
          @click="copy('install', install)"
        >
          <IconPrompt class="prompt" aria-hidden="true" />
          <code>{{ install }}</code>
          <CopyIcon :copied="copied === 'install'" :failed="failed === 'install'" />
        </button>
        <!-- 用 div 而不是 p：RegistrySetup 里有 dialog，p 不能包含它 -->
        <div class="first-time">第一次安装？<RegistrySetup :npmrc="detail.npmrc" /></div>
      </section>

      <section v-if="detail.repositoryUrl" class="item">
        <h2>仓库</h2>
        <a
          :href="detail.repositoryUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="value link"
        >
          <component :is="repositoryIcon" class="link-icon" aria-hidden="true" />
          <span>{{ shortUrl(detail.repositoryUrl) }}</span>
        </a>
      </section>

      <section v-if="homepage" class="item">
        <h2>主页</h2>
        <a :href="homepage" target="_blank" rel="noopener noreferrer" class="value link">
          <IconLink class="link-icon" aria-hidden="true" />
          <span>{{ shortUrl(homepage) }}</span>
        </a>
      </section>

      <section v-if="detail.pagesUrl" class="item">
        <h2>文档</h2>
        <a :href="detail.pagesUrl" target="_blank" rel="noopener noreferrer" class="value link">
          <IconBook class="link-icon" aria-hidden="true" />
          <span>{{ shortUrl(detail.pagesUrl) }}</span>
        </a>
      </section>

      <div class="item pair">
        <section>
          <h2>版本</h2>
          <p class="value">{{ detail.version }}</p>
        </section>
        <section v-if="detail.license">
          <h2>License</h2>
          <p class="value">{{ detail.license }}</p>
        </section>
      </div>

      <section class="item">
        <h2>最近发布</h2>
        <p class="value"><RelativeTime :value="detail.publishedAt" /></p>
      </section>

      <div class="item pair">
        <section>
          <h2>解包体积</h2>
          <p class="value">{{ formatSize(detail.unpackedSize) }}</p>
        </section>
        <section>
          <h2>文件数</h2>
          <p class="value">{{ detail.fileCount }}</p>
        </section>
      </div>

      <section v-if="engines.length > 0" class="item">
        <h2>运行环境</h2>
        <p v-for="[name, range] in engines" :key="name" class="value">
          {{ name }} <span class="muted">{{ range }}</span>
        </p>
      </section>

      <section v-if="detail.author" class="item">
        <h2>作者</h2>
        <p class="value">{{ detail.author }}</p>
      </section>

      <section v-if="detail.keywords.length > 0" class="item">
        <h2>关键词</h2>
        <p class="keywords">
          <a
            v-for="keyword in detail.keywords"
            :key="keyword"
            :href="withBase(`/packages/?q=${encodeURIComponent(keyword)}`)"
            >{{ keyword }}</a
          >
        </p>
      </section>

      <section v-if="detail.registryWebUrl" class="item">
        <h2>包页面</h2>
        <a
          :href="detail.registryWebUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="value link"
        >
          <IconGitLab class="link-icon" aria-hidden="true" />
          <span>在 GitLab 中查看</span>
        </a>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--vp-c-text-3);
  font-size: 14px;
  text-decoration: none;
  transition: color 0.2s;
}

.back-icon {
  width: 16px;
  height: 16px;
}

.back:hover {
  color: var(--vp-c-text-1);
}

/* 头部 */
.header {
  margin-top: 16px;
  padding-bottom: 32px;
}

.title {
  margin: 0;
  font-size: 26px;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

@media (min-width: 640px) {
  .title {
    font-size: 32px;
  }
}

.marks {
  display: flex;
  gap: 6px;
  margin: 10px 0 0;
}

.marks:empty {
  display: none;
}

.mark {
  padding: 0 6px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 4px;
  color: var(--vp-c-text-2);
  font-size: 12px;
  font-weight: 500;
  line-height: 20px;
}

.description {
  max-width: 640px;
  margin: 12px 0 0;
  color: var(--vp-c-text-2);
  font-size: 17px;
  line-height: 1.6;
}

.deprecated {
  margin: 12px 0 0;
  color: var(--vp-c-danger-1);
  font-size: 14px;
}

/* 正文：标签页 + 侧栏 */
.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 48px;
}

@media (min-width: 960px) {
  .body {
    grid-template-columns: minmax(0, 1fr) 320px;
    gap: 64px;
  }
}

.main {
  min-width: 0;
}

.tabs {
  display: flex;
  gap: 28px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.tabs button {
  margin-bottom: -1px;
  padding: 10px 0;
  border-bottom: 2px solid transparent;
  color: var(--vp-c-text-2);
  font-size: 15px;
  transition:
    color 0.2s,
    border-color 0.2s;
}

.tabs button:hover {
  color: var(--vp-c-text-1);
}

.tabs button[aria-selected='true'] {
  border-color: var(--vp-c-text-1);
  color: var(--vp-c-text-1);
  font-weight: 500;
}

.tabs button:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.tab-count {
  margin-left: 6px;
  color: var(--vp-c-text-3);
  font-size: 13px;
  font-weight: 400;
}

.panel {
  padding-top: 24px;
}

.readme {
  padding-top: 8px;
}

/* README 开头的一级标题通常就是包名，和页面标题重复 */
.readme :deep(h1:first-child) {
  display: none;
}

.readme :deep(h1:first-child + *) {
  margin-top: 16px;
}

.empty {
  padding-top: 24px;
  color: var(--vp-c-text-3);
}

.dependency-group + .dependency-group {
  margin-top: 32px;
}

.dependency-group h3 {
  margin: 0 0 8px;
  font-size: 16px;
}

.count {
  margin-left: 4px;
  color: var(--vp-c-text-3);
  font-weight: 400;
}

.dependency-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.dependency-list li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin: 0;
  padding: 8px 0;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 14px;
}

.range {
  color: var(--vp-c-text-3);
  font-variant-numeric: tabular-nums;
}

/* 侧栏：每项是「小号标签 + 数值」，项与项之间一条分隔线 */
.side {
  min-width: 0;
}

.item {
  padding: 16px 0;
  border-bottom: 1px solid var(--vp-c-divider);
}

.item:first-child {
  padding-top: 8px;
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.side h2 {
  margin: 0 0 6px;
  padding: 0;
  border: none;
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  letter-spacing: normal;
}

.value {
  margin: 0;
  color: var(--vp-c-text-1);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.muted {
  color: var(--vp-c-text-2);
  font-weight: 400;
}

.link {
  display: flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  transition: color 0.2s;
}

.link:hover {
  color: var(--vp-c-brand-1);
}

.link-icon {
  flex: none;
  width: 18px;
  height: 18px;
}

.link span {
  min-width: 0;
}

/* 安装命令：带提示符的输入框样式，整块点击复制 */
.install {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  text-align: left;
  transition: border-color 0.2s;
}

.install:hover {
  border-color: var(--vp-c-text-3);
}

.install:hover :deep(.copy-icon:not(.copied, .failed)) {
  color: var(--vp-c-text-1);
}

.install:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
}

.prompt {
  flex: none;
  width: 14px;
  height: 14px;
  color: var(--vp-c-text-3);
}

/* 命令保持一行，包名很长时在框内横向滚动（不显示滚动条）；复制拿到的总是完整命令 */
.install code {
  flex: 1;
  min-width: 0;
  padding: 0;
  overflow-x: auto;
  background: none;
  color: var(--vp-c-text-1);
  font-size: 13px;
  white-space: nowrap;
  scrollbar-width: none;
  /* 右边缘渐隐，提示命令没有显示完、可以横向滚动 */
  mask-image: linear-gradient(to right, #000 calc(100% - 16px), transparent);
}

.first-time {
  margin-top: 8px;
  color: var(--vp-c-text-3);
  font-size: 13px;
}

.keywords {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  font-size: 15px;
}

.keywords a {
  color: var(--vp-c-text-1);
  text-decoration: none;
  transition: color 0.2s;
}

.keywords a:hover {
  color: var(--vp-c-brand-1);
}
</style>

<style>
/* 详情页标签页和侧栏并排，放宽正文宽度（页面 frontmatter 设置了 pageClass: package-page） */
@media (min-width: 960px) {
  .Layout.package-page .VPDoc:not(.has-sidebar) .container,
  .Layout.package-page .VPDoc:not(.has-sidebar) .content,
  .Layout.package-page .VPDoc .content-container {
    max-width: 1104px;
  }
}
</style>
