/** 使用者把节点拖到了哪里：相对原来位置的偏移，记在浏览器里，下次打开还在 */

import type { Ref } from 'vue'

import { ref, computed, onMounted } from 'vue'

import type { Offset } from './layout'

const STORAGE_KEY = 'repo-mind-map-positions'

interface Positions {
  offsets: Ref<Record<string, Offset>>
  /** 当前的图上有没有东西被挪动过 */
  isChanged: Ref<boolean>
  /** 最后挪动的一个，叠在别的节点上面 */
  lastMoved: Ref<string>
  /** 在画布自己的坐标里移动，不受缩放影响 */
  moveBy: (key: string, x: number, y: number) => void
  save: () => void
  /** 只恢复当前的图，别的图上拖好的不动 */
  reset: () => void
}

/** 存的内容可能来自旧版本或被改过，只取格式正确的 */
function parseOffsets(raw: string): Record<string, Offset> {
  const saved = JSON.parse(raw) as Record<string, Partial<Offset> | null> | null
  const offsets: Record<string, Offset> = {}
  const entries = Object.entries(saved ?? {})
  for (const [key, offset] of entries) {
    if (Number.isFinite(offset?.x) && Number.isFinite(offset?.y)) offsets[key] = offset as Offset
  }
  return offsets
}

/** isOnMap：这个 id 在不在当前的图上。几张图的偏移存在一起 */
export function usePositions(isOnMap: (key: string) => boolean): Positions {
  const offsets = ref<Record<string, Offset>>({})
  const lastMoved = ref('')

  function moveBy(key: string, x: number, y: number): void {
    const current = offsets.value[key] ?? { x: 0, y: 0 }
    offsets.value = { ...offsets.value, [key]: { x: current.x + x, y: current.y + y } }
    lastMoved.value = key
  }

  function save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(offsets.value))
    } catch {
      // 浏览器禁用了存储：这次照常能拖，只是下次打开不记得
    }
  }

  function reset(): void {
    offsets.value = Object.fromEntries(
      Object.entries(offsets.value).filter(([key]) => !isOnMap(key)),
    )
    lastMoved.value = ''
    save()
  }

  onMounted(() => {
    try {
      offsets.value = parseOffsets(localStorage.getItem(STORAGE_KEY) ?? '{}')
    } catch {
      // 读不到或内容坏了，就用原来的布局
    }
  })

  const isChanged = computed(() => Object.keys(offsets.value).some((key) => isOnMap(key)))
  return { offsets, isChanged, lastMoved, moveBy, save, reset }
}
