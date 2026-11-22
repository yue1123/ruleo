// 调试 Vue + Tailwind 的应用：用来试 @ruleo/tailwind-config 的工具类和 @ruleo/eslint-config 的 Tailwind 规则

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  plugins: [vue(), tailwindcss(), conventions({ i18nImages: { defaultLang: 'zh' } })],
})
