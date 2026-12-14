<script setup lang="ts">
import { withBase } from 'vitepress'
import IconChevronRight from '~icons/tabler/chevron-right'

import type { VisualKind } from './FeatureVisual.vue'

import FeatureVisual from './FeatureVisual.vue'

interface Feature {
  visual: VisualKind
  label: string
  title: string
  text: string
  link: { text: string; href: string }
}

/** 项目的六点特色，排在首屏下面；标题来自 docs/spec.md */
const FEATURES: Feature[] = [
  {
    visual: 'agents',
    label: 'Agent',
    title: 'Agent 是一等公民',
    text: '对 Agent 极度友好的原生架构，整个系统都围绕它的顺畅运行来设计。',
    link: { text: '认识生成的项目', href: '/guide/project' },
  },
  {
    visual: 'layers',
    label: '分层',
    title: '代码是 Agent 的第一提示词',
    text: '目录分层、命名和类型约定处处一致，Agent 读过现有代码，就知道新代码该写在哪、怎么写。',
    link: { text: '分层规则', href: '/guide/depcheck/#layers' },
  },
  {
    visual: 'error',
    label: '反馈回路',
    title: '反馈回路友好',
    text: '每条报错的第一行都是一句完整的改法，人和 Agent 都不用猜，反馈回路友好',
    link: { text: '照着报错修', href: '/guide/depcheck/fixing' },
  },
  {
    visual: 'config',
    label: '配置',
    title: '薄配置',
    text: '每个项目只需配短短几行，核心规则全放在共享包里集中维护，升级一下包就能同步最新能力。',
    link: { text: '接入已有项目', href: '/guide/existing-project' },
  },
  {
    visual: 'speed',
    label: '工具链',
    title: '快，更快，再快',
    text: '以缓存与 Rust 原生工具链驱动，减少本地开发与流水线中的等待耗时。',
    link: { text: '日常开发流程', href: '/guide/workflow' },
  },
  {
    visual: 'hooks',
    label: 'Git hooks',
    title: '约定不靠自觉',
    text: '把代码分层、依赖规范、Commit 格式全变成工具能跑的硬规则，一违规马上报错。',
    link: { text: 'Git hooks', href: '/guide/git-hooks/' },
  },
]
</script>

<template>
  <section class="features" aria-labelledby="features-heading">
    <header class="header">
      <h2 id="features-heading" class="home-heading">为 Agent 时代准备的前端基建。</h2>
      <p class="home-lead">
        靠人记住的约定，换了人、换成 Agent 就守不住。ruleo 把约定写成工具能跑的规则，人和 Agent
        读到的是同一套。
      </p>
    </header>

    <ul class="grid">
      <li v-for="feature in FEATURES" :key="feature.title" class="cell">
        <FeatureVisual class="visual" :kind="feature.visual" />
        <p class="home-label">{{ feature.label }}</p>
        <h3 class="title">{{ feature.title }}</h3>
        <p class="text">{{ feature.text }}</p>
        <a class="home-link" :href="withBase(feature.link.href)">
          {{ feature.link.text }}
          <IconChevronRight aria-hidden="true" />
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.features {
  padding: 96px var(--home-gutter) 0;
  scroll-margin-top: var(--vp-nav-height);
}

.header {
  margin-bottom: 56px;
}

/* 两列，格子之间只有细分隔线：顶上一条通栏线，每格底边一条，左列右边一条 */
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--home-line);
  list-style: none;
}

.cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 40px 40px 44px;
  border-bottom: 1px solid var(--home-line);
}

.cell:nth-child(odd) {
  padding-left: 0;
  border-right: 1px solid var(--home-line);
}

.cell:nth-child(even) {
  padding-right: 0;
}

.visual {
  align-self: stretch;
  margin-bottom: 32px;
}

.title {
  margin: 12px 0 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 28px;
  letter-spacing: -0.01em;
  color: var(--vp-c-text-1);
}

.text {
  max-width: 28em;
  margin: 10px 0 20px;
  font-size: 15px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

/* 链接放在格子底部，同一行的两格对齐 */
.cell > .home-link {
  margin-top: auto;
}

@media (max-width: 767px) {
  .features {
    padding-top: 72px;
  }

  .header {
    margin-bottom: 40px;
  }

  .grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .cell,
  .cell:nth-child(odd),
  .cell:nth-child(even) {
    padding: 32px 0 36px;
    border-right: none;
  }
}
</style>
