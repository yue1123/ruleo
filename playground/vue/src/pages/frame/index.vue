<script setup lang="ts">
import { useTemplateRef } from 'vue'

import { frame } from '@ruleo/frame'
import { useFollowPointer } from '@/composables/useFollowPointer'

const area = useTemplateRef<HTMLElement>('area')
const dot = useTemplateRef<HTMLElement>('dot')
const { frames } = useFollowPointer(area, dot)

/** 安排一个会抛错的回调：错误出现在控制台，点照样跟着指针走 */
function scheduleThrowing(): void {
  frame.read(() => {
    throw new Error('演示：一个回调抛错，其他回调照常执行')
  })
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div
      ref="area"
      class="relative h-40 overflow-hidden rounded-sm bg-gray-100"
      data-testid="follow-area"
    >
      <div
        ref="dot"
        class="absolute -top-2 -left-2 size-4 rounded-full bg-blue-500"
        data-testid="follow-dot"
      />
    </div>
    <div class="flex items-center gap-3 text-sm">
      <button class="rounded-sm border px-2 py-1" type="button" @click="scheduleThrowing">
        让一个回调抛错
      </button>
      <span class="text-gray-500" data-testid="frame-count">已执行 {{ frames }} 帧</span>
    </div>
  </div>
</template>
