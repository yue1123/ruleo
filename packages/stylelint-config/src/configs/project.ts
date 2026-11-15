/**
 * 本项目自己的约定，排在官方预设和属性顺序之后。
 */

import type { Config } from 'stylelint'

import {
  mediaPrefersReducedMotion,
  ruleName as reducedMotion,
} from '../rules/media-prefers-reduced-motion.ts'

export const projectConfig: Config = {
  plugins: [mediaPrefersReducedMotion],
  rules: {
    [reducedMotion]: true,
  },
}
