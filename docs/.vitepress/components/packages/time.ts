/**
 * 日期显示。页面在构建时渲染，构建机器的时区和读者的不一定相同，所以：
 * 服务端渲染先写 UTC 日期（与时区无关，保证 hydration 一致），浏览器挂载后再换成读者本地的日期或相对时间
 * （见 LocalDate.vue、RelativeTime.vue）
 */

/** ISO 时间 → UTC 日期 `2026-11-15`，只用于服务端渲染的初始内容 */
export function formatUtcDate(iso: string): string {
  return iso.slice(0, 10)
}

/** ISO 时间 → 读者本地时区的日期 `2026-11-16` */
export function formatLocalDate(iso: string): string {
  const date = new Date(iso)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

const RELATIVE_FORMAT = new Intl.RelativeTimeFormat('zh-CN', { numeric: 'auto' })

/** ISO 时间 → 「3 天前」；不到一分钟显示「刚刚」 */
export function formatRelative(iso: string, now = Date.now()): string {
  const seconds = (Date.parse(iso) - now) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return RELATIVE_FORMAT.format(Math.round(seconds / size), unit)
  }
  return '刚刚'
}
