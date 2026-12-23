// 样例里引用、本包没有安装的第三方模块：只声明样例用到的签名，让 tsc 能检查样例文件。
// lint 规则只看 import 的模块名，不需要真的装这些包

declare module 'es-toolkit' {
  export function debounce<F extends (...parameters: never[]) => void>(callback: F, wait: number): F
}

declare module 'lodash-es' {
  export function debounce<F extends (...parameters: never[]) => void>(callback: F, wait: number): F
}

declare module 'lodash/debounce'

declare module '@tanstack/vue-query' {
  export function useQuery<T>(options: {
    queryKey: readonly unknown[]
    queryFn: () => Promise<T>
  }): {
    data: { value: T | undefined }
  }
}

declare module '@ruleo/frame' {
  export const frame: Record<'read' | 'update' | 'render', (callback: () => void) => void>
}
