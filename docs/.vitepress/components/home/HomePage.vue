<script setup lang="ts">
import { withBase } from 'vitepress'

import SceneCanvas from './SceneCanvas.vue'
import HomeFeatures from './HomeFeatures.vue'
import { createStrata } from './scenes/strata'

/** 基建的四个板块，还没有文档的先标「规划中」 */
const PILLARS = [
  { name: '共享配置', link: '/guide/' },
  { name: 'NPM 包' },
  { name: '开发 CLI' },
  { name: 'UI 组件库' },
]

/** 给读屏软件的动画说明 */
const SCENE_LABEL = '四层粒子薄板叠成的基建，项目立在最上面，一只像素螃蟹在项目之间跳来跳去'
</script>

<template>
  <section class="portal">
    <SceneCanvas class="backdrop" :factory="createStrata" :label="SCENE_LABEL" />
    <div class="veil" aria-hidden="true" />

    <div class="content">
      <h1 class="name">ruleo</h1>
      <p class="lead">所有前端项目，<br />从这里开始。</p>
      <p class="sub">一套基建标准，统一维护，跨项目复用。</p>
      <div class="actions">
        <a class="button brand" :href="withBase('/guide/getting-started')">开始使用</a>
        <a class="button alt" :href="withBase('/design/decisions/')">架构决策</a>
      </div>
    </div>

    <nav class="pillars" aria-label="基建板块">
      <template v-for="(pillar, index) in PILLARS" :key="pillar.name">
        <a v-if="pillar.link" class="pillar" :href="withBase(pillar.link)">
          <span class="no">0{{ index + 1 }}</span
          >{{ pillar.name }}
        </a>
        <span v-else class="pillar is-planned">
          <span class="no">0{{ index + 1 }}</span
          >{{ pillar.name }}<span class="soon">规划中</span>
        </span>
      </template>
    </nav>
  </section>

  <HomeFeatures />
</template>

<style scoped>
.portal {
  /* 文字和底部板块列表的左边距：与 VitePress 内容区（1280px）的左边对齐 */
  --portal-gutter: max(24px, calc((100vw - 1280px) / 2 + 32px));
  position: relative;
  height: calc(100svh - var(--vp-nav-height));
  min-height: 560px;
  background: var(--vp-c-bg);
}

/* 宽屏时导航栏是固定定位、首页顶部透明：画面往上铺到导航栏下面。只占屏幕的 4/5，让下面的特色卡片露出一截 */
@media (min-width: 960px) {
  .portal {
    height: 80svh;
    margin-top: calc(-1 * var(--vp-nav-height));
  }
}

/*
 * 画布比首屏高出 --scene-bleed 像素（不带单位，SceneCanvas 按数字读），只伸到特色卡片上方的留白里（HomeFeatures 的上内边距是 72px）：
 * 地面网格从首屏底边上方 --fade-start 处开始淡出，在卡片之前淡完，不在首屏底边被切断，也不出现在卡片后面。
 * SceneCanvas 读 --scene-bleed，取景时不把多出来的一段算进去
 */
/* 选择器多写一层 .portal：SceneCanvas 自己把画布设成了 height: 100%，要盖过它 */
.portal > .backdrop {
  --scene-bleed: 56;
  --fade-start: 180px;
  position: absolute;
  top: 0;
  left: 0;
  height: calc(100% + var(--scene-bleed) * 1px);
  /* 动画整体淡一点，不和文字抢 */
  opacity: 0.82;
  /* 中间加一个停靠点：前半段淡得快，淡出在首屏里就看得出来，后半段拖一条很淡的尾巴 */
  mask-image: linear-gradient(
    to bottom,
    #000 calc(100% - var(--scene-bleed) * 1px - var(--fade-start)),
    rgb(0 0 0 / 30%) calc(100% - var(--scene-bleed) * 1px - var(--fade-start) / 3),
    transparent 100%
  );
}

/* 文字下面垫一层渐变，保证压在动画上也看得清 */
.veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    ellipse 46% 52% at 18% 50%,
    color-mix(in srgb, var(--vp-c-bg) 78%, transparent) 0%,
    color-mix(in srgb, var(--vp-c-bg) 40%, transparent) 55%,
    transparent 100%
  );
}

.content {
  position: absolute;
  top: 50%;
  left: var(--portal-gutter);
  max-width: 520px;
  transform: translateY(-50%);
  pointer-events: none;
}

.name {
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: clamp(56px, 8.5vw, 112px);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.055em;
  color: var(--vp-c-text-1);
}

.lead {
  margin: 28px 0 0;
  font-size: clamp(26px, 3.4vw, 40px);
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
  color: var(--vp-c-text-1);
}

.sub {
  margin: 16px 0 0;
  font-size: 16px;
  line-height: 1.7;
  color: var(--vp-c-text-2);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 36px;
}

.button {
  display: inline-block;
  padding: 0 22px;
  border: 1px solid transparent;
  border-radius: 22px;
  font-size: 14px;
  font-weight: 600;
  line-height: 42px;
  text-decoration: none;
  pointer-events: auto;
  transition:
    background-color 0.2s,
    border-color 0.2s;
}

.button.brand {
  border-color: var(--vp-button-brand-border);
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.button.brand:hover {
  border-color: var(--vp-button-brand-hover-border);
  background: var(--vp-button-brand-hover-bg);
}

.button.alt {
  border-color: var(--vp-c-border);
  background: color-mix(in srgb, var(--vp-c-bg) 70%, transparent);
  color: var(--vp-c-text-1);
}

.button.alt:hover {
  border-color: var(--vp-c-text-2);
}

.pillars {
  position: absolute;
  bottom: 32px;
  left: var(--portal-gutter);
  display: flex;
  flex-wrap: wrap;
  gap: 8px 28px;
  pointer-events: none;
}

.pillar {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  text-decoration: none;
}

a.pillar {
  pointer-events: auto;
}

a.pillar:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.pillar.is-planned {
  color: var(--vp-c-text-3);
}

.no {
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  color: var(--vp-c-text-3);
}

.soon {
  margin-left: 2px;
  font-size: 11px;
}

/* 窄屏：动画在上半部分，文字压在下半部分 */
@media (max-width: 959px) {
  /* 首屏底部已经被渐变盖成背景色，画布不用往下伸 */
  .portal > .backdrop {
    --scene-bleed: 0;
    mask-image: none;
  }

  .veil {
    background: linear-gradient(
      0deg,
      var(--vp-c-bg) 0%,
      var(--vp-c-bg) 22%,
      color-mix(in srgb, var(--vp-c-bg) 70%, transparent) 40%,
      transparent 58%
    );
  }

  /* 非宽屏时文字居中 */
  .content {
    top: auto;
    right: 24px;
    left: 24px;
    bottom: 96px;
    max-width: none;
    transform: none;
    text-align: center;
  }

  .lead {
    margin-top: 16px;
  }

  .actions {
    justify-content: center;
    margin-top: 24px;
  }

  .pillars {
    right: 24px;
    left: 24px;
    bottom: 24px;
    justify-content: center;
    gap: 6px 18px;
  }
}

@media (max-width: 520px) {
  .content,
  .pillars {
    left: 16px;
    right: 16px;
  }

  .sub {
    font-size: 14px;
  }

  .pillar {
    font-size: 13px;
  }
}
</style>
