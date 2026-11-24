<script setup lang="ts">
// 图标是 Fluent Emoji 的 3D 版（https://github.com/microsoft/fluentui-emoji，MIT，许可证在 icons/LICENSE），缩到了 96px
import memo from './icons/memo.png'
import robot from './icons/robot.png'
import locked from './icons/locked.png'
import feather from './icons/feather.png'
import lightBulb from './icons/light-bulb.png'
import highVoltage from './icons/high-voltage.png'

/** 项目的六点特色，排在首屏动画下面；标题来自 docs/spec.md */
const FEATURES = [
  {
    icon: robot,
    title: 'Agent 是一等公民',
    text: '对 Agent 极度友好的原生架构，整个系统都围绕它的顺畅运行来设计。',
  },
  {
    icon: memo,
    title: '代码是 Agent 的第一提示词',
    text: '目录分层、命名和类型约定处处一致，Agent 读过现有代码，就知道新代码该写在哪、怎么写。',
  },
  {
    icon: lightBulb,
    title: '报错信息友好',
    text: '每条报错的第一行都是一句完整的改法，人和 Agent 都不用猜。',
  },
  {
    icon: feather,
    title: '薄配置',
    text: '每个项目只需配短短几行，核心规则全放在共享包里集中维护，升级一下包就能同步最新能力。',
  },
  {
    icon: highVoltage,
    title: '快，更快，再快',
    text: '以缓存与 Rust 原生工具链驱动减少本地开发与流水线中的等待耗时。',
  },
  {
    icon: locked,
    title: '约定不靠自觉',
    text: '把代码分层、依赖规范、Commit 格式全变成工具能跑的硬规则，一违规马上报错。',
  },
]

/** 把指针在卡片里的位置写进 CSS 变量，悬停时的高光跟着指针走 */
function track(event: PointerEvent): void {
  const card = event.currentTarget
  if (!(card instanceof HTMLElement)) return
  const rect = card.getBoundingClientRect()
  card.style.setProperty('--spot-x', `${event.clientX - rect.left}px`)
  card.style.setProperty('--spot-y', `${event.clientY - rect.top}px`)
}
</script>

<template>
  <section class="features" aria-label="项目特色">
    <ul class="grid">
      <li v-for="feature in FEATURES" :key="feature.title" class="card" @pointermove="track">
        <span class="icon">
          <img class="glyph" :src="feature.icon" alt="" width="28" height="28" />
        </span>
        <h2 class="title">{{ feature.title }}</h2>
        <p class="text">{{ feature.text }}</p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.features {
  /* 左右边距与首屏文字一致：和 VitePress 内容区（1280px）对齐 */
  /* 没有自己的背景：首屏动画的画布往下伸到这里，地面网格在卡片后面淡出。叠在画布上面，卡片才接得到指针 */
  position: relative;
  z-index: 1;
  padding: 72px max(24px, calc((100vw - 1280px) / 2 + 32px)) 96px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.card {
  /* 悬停时的强调色：和「开始使用」按钮同一个黄色 */
  --card-accent: var(--vp-button-brand-bg);
  position: relative;
  overflow: hidden;
  padding: 24px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
  transition:
    transform 0.25s ease,
    border-color 0.25s ease;
}

/* 跟着指针走的高光：位置由 track() 写进 --spot-x / --spot-y */
.card::before {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    260px circle at var(--spot-x, 50%) var(--spot-y, 0%),
    color-mix(in srgb, var(--card-accent) 16%, transparent),
    transparent 70%
  );
  opacity: 0;
  pointer-events: none;
  content: '';
  transition: opacity 0.25s ease;
}

.card:hover {
  border-color: color-mix(in srgb, var(--card-accent) 60%, transparent);
  transform: translateY(-3px);
}

.card:hover::before {
  opacity: 1;
}

.icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 8px;
  background: var(--vp-c-default-soft);
  transition: transform 0.25s ease;
}

.glyph {
  display: block;
  width: 28px;
  height: 28px;
}

.card:hover .icon {
  transform: scale(1.08) rotate(-4deg);
}

.title {
  position: relative;
  margin: 20px 0 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  color: var(--vp-c-text-1);
}

.text {
  position: relative;
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 24px;
  color: var(--vp-c-text-2);
}

@media (max-width: 959px) {
  .features {
    padding-top: 48px;
    padding-bottom: 64px;
  }

  .grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* 减弱动态效果：保留变色和高光，不位移、不缩放 */
@media (prefers-reduced-motion: reduce) {
  .card,
  .card::before,
  .icon {
    transition: none;
  }

  .card:hover,
  .card:hover .icon {
    transform: none;
  }
}
</style>
