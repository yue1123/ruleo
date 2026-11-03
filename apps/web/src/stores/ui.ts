import { create } from 'zustand'

/** 纯客户端 UI 状态（主题、侧边栏等）。服务端数据不要放这里 */
interface UIState {
  keyword: string
  setKeyword: (keyword: string) => void
}

export const useUIStore = create<UIState>((set) => ({
  keyword: '',
  setKeyword: (keyword) => set({ keyword }),
}))
