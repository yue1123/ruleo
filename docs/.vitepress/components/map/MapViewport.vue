<script setup lang="ts">
import { ref, computed } from 'vue'
import IconPlus from '~icons/tabler/plus'
import IconMinus from '~icons/tabler/minus'
import IconReset from '~icons/tabler/restore'
import IconFull from '~icons/tabler/maximize'
import IconExitFull from '~icons/tabler/minimize'
import IconFit from '~icons/tabler/arrows-diagonal-minimize-2'

import type { Bounds } from './layout'
import type { Grabbed } from './pan-zoom'

import { usePanZoom } from './pan-zoom'

const props = defineProps<{
  /** 画框里没有被工具栏、详情盖住的部分，相对画框左上角 */
  visible: () => Bounds
  /** 内容的范围，包括被拖到外面的节点 */
  bounds: Bounds
  /** 按下的地方是不是能单独拖的东西 */
  grab: (target: Element) => Grabbed | undefined
  /** 有节点被挪动过，可以恢复 */
  canReset: boolean
  /** 所有分组都展开了 */
  isExpanded: boolean
}>()

defineEmits<{ reset: []; toggleAll: [] }>()

/** 全屏：连导航栏也盖住 */
const isFull = defineModel<boolean>('full', { required: true })

const frame = ref<HTMLElement>()

const {
  transform,
  isDragging,
  isAnimated,
  isReady,
  hasMoved,
  percent,
  canZoomIn,
  canZoomOut,
  zoomBy,
  fit,
  reveal,
  hold,
  settle,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onClickCapture,
  onWheel,
} = usePanZoom(frame, {
  visible: () => props.visible(),
  bounds: () => props.bounds,
  grab: (target) => props.grab(target),
})

const stageStyle = computed(() => {
  const { x, y, scale } = transform.value
  return { transform: `translate(${x}px, ${y}px) scale(${scale})` }
})

/** 底纹跟着画布一起动，拖动时看得出是在移动画布 */
const dotsStyle = computed(() => {
  const { x, y, scale } = transform.value
  return { backgroundPosition: `${x}px ${y}px`, backgroundSize: `${24 * scale}px ${24 * scale}px` }
})

defineExpose({ reveal, fit, hold, settle })
</script>

<template>
  <div class="viewport">
    <!-- 拖动和滚轮只是移动画面：键盘用 Tab 走到节点时画面会自己跟过去，缩放有按钮 -->
    <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions, vuejs-accessibility/click-events-have-key-events -- 见上一行 -->
    <div
      ref="frame"
      class="frame"
      :class="{ dragging: isDragging }"
      :style="dotsStyle"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @click.capture="onClickCapture"
      @wheel="onWheel"
      @dragstart.prevent
    >
      <div class="stage" :class="{ animated: isAnimated, ready: isReady }" :style="stageStyle">
        <slot />
      </div>
    </div>

    <div class="controls" role="group" aria-label="画布">
      <button type="button" class="text" @click="$emit('toggleAll')">
        {{ isExpanded ? '全部收起' : '全部展开' }}
      </button>
      <button type="button" title="缩小" :disabled="!canZoomOut" @click="zoomBy(-1)">
        <IconMinus aria-hidden="true" /><span class="visually-hidden">缩小</span>
      </button>
      <span class="percent">{{ percent }}%</span>
      <button type="button" title="放大" :disabled="!canZoomIn" @click="zoomBy(1)">
        <IconPlus aria-hidden="true" /><span class="visually-hidden">放大</span>
      </button>
      <button v-if="canReset" type="button" title="恢复原来的布局" @click="$emit('reset')">
        <IconReset aria-hidden="true" /><span class="visually-hidden">恢复原来的布局</span>
      </button>
      <button type="button" title="看整张图" @click="fit()">
        <IconFit aria-hidden="true" /><span class="visually-hidden">看整张图</span>
      </button>
      <button type="button" :title="isFull ? '退出全屏' : '全屏'" @click="isFull = !isFull">
        <IconExitFull v-if="isFull" aria-hidden="true" />
        <IconFull v-else aria-hidden="true" />
        <span class="visually-hidden">{{ isFull ? '退出全屏' : '全屏' }}</span>
      </button>
    </div>
    <!-- 会了就不用再提示，免得一直挡着图 -->
    <p v-if="!hasMoved" class="hint">
      点数字展开，拖动节点调整位置，拖动空白处或滚轮移动画布，捏合或 Ctrl / ⌘ + 滚轮缩放
    </p>
  </div>
</template>

<style scoped>
.viewport {
  height: 100%;
}

.frame {
  position: relative;
  /* clip 而不是 hidden：hidden 仍然能被脚本和焦点滚动，会和拖动的位移对不上 */
  overflow: clip;
  height: 100%;
  background-image: radial-gradient(circle, var(--map-dot) 1px, transparent 1px);
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.frame.dragging,
.frame.dragging :deep(button) {
  cursor: grabbing;
}

/* 原点就是导图的中心；摆好位置之前不显示，免得从左上角跳过来 */
.stage {
  position: absolute;
  top: 0;
  left: 0;
  visibility: hidden;
  transform-origin: 0 0;
}

.stage.ready {
  visibility: visible;
}

/* 时长和曲线与 motion.ts 的节点动画一致（这条贝塞尔就是三次方缓出） */
.stage.animated {
  transition: transform 0.28s cubic-bezier(0.3333, 1, 0.6667, 1);
}

.controls {
  position: absolute;
  bottom: 16px;
  left: 16px;
  display: flex;
  align-items: center;
  border: 1px solid var(--vp-c-border);
  border-radius: 4px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-1);
}

.controls button {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
}

.controls .text {
  width: auto;
  padding: 0 12px;
  border-right: 1px solid var(--vp-c-border);
  font-size: 13px;
}

.controls button:hover:not(:disabled) {
  color: var(--map-accent);
}

.controls button:disabled {
  color: var(--vp-c-text-3);
  cursor: not-allowed;
}

.controls button:focus-visible {
  outline: 2px solid var(--map-accent);
  outline-offset: -2px;
}

.percent {
  width: 42px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.viewport .hint {
  position: absolute;
  bottom: 62px;
  left: 16px;
  margin: 0;
  padding: 0 8px;
  border-radius: 4px;
  background: var(--vp-c-bg);
  font-size: 12px;
  line-height: 24px;
  color: var(--vp-c-text-2);
  pointer-events: none;
}

/* 窄屏：按层缩进的大纲，跟着页面滚动。断点和 pan-zoom.ts 的 LIST_QUERY 一致 */
@media (max-width: 767px) {
  .frame {
    overflow: visible;
    height: auto;
    background-image: none;
    cursor: auto;
    touch-action: auto;
    user-select: auto;
  }

  .stage {
    position: static;
    visibility: visible;
    transform: none !important;
  }

  .controls,
  .viewport .hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stage.animated {
    transition: none;
  }
}
</style>
