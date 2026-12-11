export const STATUS = {
  Active: 'active',
  Disabled: 'disabled',
} as const

export type Status = (typeof STATUS)[keyof typeof STATUS]
