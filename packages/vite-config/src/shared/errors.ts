/**
 * 配置错误：第一行是一句完整的说明（写明怎么改），后面是细节。
 * Vite 报错时只有第一行最显眼，Agent 也往往只读第一行。
 */

export class ConventionsError extends Error {
  constructor(summary: string, details: string[] = []) {
    super([summary, ...details].join('\n'))
    this.name = 'ConventionsError'
  }
}
