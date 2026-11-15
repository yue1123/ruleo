import type { Ref } from 'vue'

import { ref } from 'vue'

export interface CopyState {
  /** 刚复制成功的是哪一项 */
  copied: Ref<string | undefined>
  /** 刚复制失败的是哪一项（非 https 页面没有剪贴板 API，或浏览器拒绝了权限） */
  failed: Ref<string | undefined>
  copy: (key: string, text: string) => Promise<void>
}

/** 复制文本到剪贴板；成功或失败的状态保留 1.5 秒，用来切换图标 */
export function useCopy(): CopyState {
  const copied = ref<string | undefined>()
  const failed = ref<string | undefined>()

  function flash(state: Ref<string | undefined>, key: string): void {
    state.value = key
    setTimeout(() => {
      if (state.value === key) state.value = undefined
    }, 1500)
  }

  async function copy(key: string, text: string): Promise<void> {
    failed.value = undefined
    copied.value = undefined
    try {
      // 非安全上下文（如 http 内网地址）中 navigator.clipboard 不存在
      if (!('clipboard' in navigator)) throw new Error('剪贴板 API 不可用')
      await navigator.clipboard.writeText(text)
      flash(copied, key)
    } catch {
      flash(failed, key)
    }
  }

  return { copied, failed, copy }
}
