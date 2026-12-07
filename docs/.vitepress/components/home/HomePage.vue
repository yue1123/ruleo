<script setup lang="ts">
import './home.css'

import { withBase } from 'vitepress'
import IconArrowDown from '~icons/tabler/arrow-down'

import SceneCanvas from './SceneCanvas.vue'
import HomeInstall from './HomeInstall.vue'
import HomeFeatures from './HomeFeatures.vue'
import { createPyramid } from './scenes/pyramid'

/** 给读屏软件的动画说明 */
const SCENE_LABEL =
  '粒子组成的金字塔外壳，里面悬浮着四层上小下大的彩色方板，可以拖动旋转，点击时外壳泛起一圈波'
</script>

<template>
  <div class="home">
    <section class="portal">
      <SceneCanvas class="backdrop" :factory="createPyramid" :label="SCENE_LABEL" />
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

      <a class="home-link cue" href="#features">
        了解特色
        <IconArrowDown aria-hidden="true" />
      </a>
    </section>

    <HomeFeatures id="features" />
    <HomeInstall />
  </div>
</template>

<style scoped>
.portal {
  position: relative;
  height: calc(100svh - var(--vp-nav-height));
  min-height: 560px;
  overflow: hidden;
}

/* 宽屏时导航栏是固定定位、首页顶部透明：画面往上铺到导航栏下面，占满整屏 */
@media (min-width: 960px) {
  .portal {
    height: 100svh;
    min-height: 680px;
    margin-top: calc(-1 * var(--vp-nav-height));
  }
}

/* 选择器多写一层 .portal：SceneCanvas 自己把画布设成了 height: 100%，要盖过它。底部渐隐，和下面的板块接上 */
.portal > .backdrop {
  position: absolute;
  inset: 0;
  opacity: 0.9;
  mask-image: linear-gradient(to bottom, #000 65%, rgb(0 0 0 / 35%) 85%, transparent 100%);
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

/* 文字区域不挡画布的指针事件（拖动、点击金字塔），只有按钮和链接接指针 */
.content {
  position: absolute;
  top: 50%;
  left: var(--home-gutter);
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

/* 底部正中提示往下看 */
.cue {
  position: absolute;
  bottom: 32px;
  left: 50%;
  flex-direction: column;
  gap: 8px;
  color: var(--vp-c-text-3);
  transform: translateX(-50%);
}

.cue:hover svg {
  transform: translateY(3px);
}

/* 窄屏：动画在上半部分（见 scenes/shared.ts 的 focus），文字压在下半部分 */
@media (max-width: 959px) {
  .portal > .backdrop {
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
    bottom: 96px;
    left: 24px;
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

  .cue {
    bottom: 24px;
  }
}

@media (max-width: 520px) {
  .content {
    right: 16px;
    left: 16px;
  }

  .sub {
    font-size: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cue:hover svg {
    transform: none;
  }
}
</style>
