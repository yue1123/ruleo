import path from 'node:path'
import { existsSync } from 'node:fs'

import type { Config, TailwindOptions } from '../types.ts'

import { pluginCustomRules } from '../rules/index.ts'
import { NOT_CHECKED } from '../rules/class-names.ts'
import { pluginBetterTailwindcss } from '../modules.ts'
import { GLOB_DTS, GLOB_VUE, GLOB_SOURCES } from '../globs.ts'
import { PACKAGE_DIGEST, stylesheetDigest } from '../cache-digest.ts'
import { withClassMessages } from '../rules/unknown-class-message.ts'

/**
 * better-tailwindcss 的副本：no-unknown-classes 换成热区报错更具体的版本，原插件对象不动。
 * 包的那一层是本包的代码，version 换成本包代码的摘要，改了报错文字 ESLint 的缓存才会失效（见 cache-digest.ts）
 */
const pluginTailwind = {
  ...pluginBetterTailwindcss,
  meta: { ...pluginBetterTailwindcss.meta, version: PACKAGE_DIGEST },
  rules: {
    ...pluginBetterTailwindcss.rules,
    'no-unknown-classes': withClassMessages(pluginBetterTailwindcss.rules['no-unknown-classes']),
  },
}

/**
 * Tailwind CSS 类名检查（换行等格式规则不开，格式交给 Prettier）：
 * - better-tailwindcss 加载项目的 CSS 入口，用 Tailwind 自己判断：热区、多语言图片类名写错（`hit-x-1.3`、`bg-i18n-baner`，报错换成了具体的中文提示，
 *   见 rules/unknown-class-message.ts）、
 *   拼接出来的类名（Tailwind 扫描不到）、重复的类名
 * - v3 的旧类名（`flex-shrink-0`、已删除的 `bg-opacity-50`）：AI 的训练数据里大量是 v3 写法，删除的类在 v4 静默失效
 * - 统一成 Tailwind 官方的规范写法（`w-4 h-4` → `size-4`、`!flex` → `flex!`），全部可自动修复：
 *   同一个意思只留一种写法。v3 改名的类两条规则都会报，修复结果相同
 * - 类名字符串里多余的空格：Prettier 不改字符串内容，规范写法合并类名（`w-4 h-4` → `size-4`）后会留下空格，靠它清掉
 * - 类名排序（`enforce-consistent-class-order`，默认的 official 顺序，和 Tailwind 官方的 Prettier 插件一致，可自动修复）：
 *   放在 ESLint 而不是 Prettier，复用上面已经加载的 CSS 入口，使用方不用另配 Prettier 插件和样式路径
 * - `ruleo/no-hit-area-after`：热区和 `after:` 抢同一个伪元素
 *
 * 不开 no-conflicting-classes：实测它把 `hit-x-2 hit-y-2`（都设置了 isolation）误报成冲突，
 * 而真正冲突的热区 + `after:` 又发现不了。
 *
 * no-unknown-classes 只检查本仓库提供的类名：热区（`hit-*`）和多语言图片（`bg-i18n-*`，由 @ruleo/vite-config 生成），
 * 判断见 rules/class-names.ts，其余类名一律放过。
 *
 * 检查所有类名时，Vue 组件 `<style>` 里自己定义的类、React 引入的普通 CSS 里的类都会被误报：
 * 插件只认 CSS 入口里的类（上游 issue #273，作者倾向于不支持）。要支持就得自己解析 `<style>`（含 SCSS 嵌套），
 * 复杂度和收益不成比例，所以只查自己提供的类名：热区的数值写错、多语言图片的名字写错。
 */
export function tailwind(options: TailwindOptions, tsconfigRootDir: string): Config[] {
  const entryPoint = path.resolve(tsconfigRootDir, options.entryPoint)
  if (!existsSync(entryPoint)) {
    throw new Error(
      `tailwind.entryPoint 指向的文件不存在，改成引入 Tailwind 的那个 CSS 文件（相对 tsconfigRootDir）：${entryPoint}`,
    )
  }
  return [
    {
      name: 'ruleo/tailwind',
      files: [...GLOB_SOURCES, GLOB_VUE],
      // 类型声明里没有类名
      ignores: [GLOB_DTS],
      plugins: { 'better-tailwindcss': pluginTailwind, ruleo: pluginCustomRules },
      settings: {
        'better-tailwindcss': {
          entryPoint,
          // 插件默认从 ESLint 的运行目录找 tailwindcss；pnpm 只把它装在项目自己的 node_modules 里，
          // 从仓库根目录运行（如提交时的 Git hooks）会找不到，所有规则只打一条警告就关掉了
          cwd: tsconfigRootDir,
        },
        // 类名对不对由 CSS 入口和它引入的文件决定（含生成的多语言图片 CSS）：它们变了，配置的 hash 跟着变，
        // ESLint 的缓存才会失效（见 cache-digest.ts）
        'ruleo/stylesheet-digest': stylesheetDigest(entryPoint),
      },
      rules: {
        'better-tailwindcss/no-unknown-classes': ['error', { ignore: [NOT_CHECKED] }],
        'better-tailwindcss/no-concatenated-classes': 'error',
        'better-tailwindcss/no-duplicate-classes': 'error',
        'better-tailwindcss/no-deprecated-classes': 'error',
        'better-tailwindcss/enforce-canonical-classes': 'error',
        'better-tailwindcss/no-unnecessary-whitespace': 'error',
        'better-tailwindcss/enforce-consistent-class-order': 'error',
        'ruleo/no-hit-area-after': 'error',
      },
    },
  ]
}
