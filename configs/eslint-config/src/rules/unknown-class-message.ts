/**
 * 把 better-tailwindcss/no-unknown-classes 对热区类名（`hit-*`）和多语言图片类名（`bg-i18n-*`）的报错
 * 换成简短的中文提示，指出该怎么写。
 * 数值写错时不逐条解释规则，直接让人参照 padding / margin：热区的数值写法和 `p-*`、`m-*` 完全相同。
 *
 * 类名对不对仍然由 Tailwind 判断（插件按项目的 CSS 入口编译类名），这里只改报错文字，其他类名的报错原样保留。
 * 插件报错时调用的是传给它的 context.report，带着已经拼好的 message 和 `data.className`
 * （见插件 lib/utils/rule.js 的 createRule），所以包一层 context、按 `data.className` 认出热区类名。
 * 插件改了这个格式时报错会退回成原来的英文提示，不会漏报；test/unknown-class-message.test.ts 会失败提醒。
 */

import type { Rule } from 'eslint'

import { parseHitArea, isHitAreaClass, isI18nImageClass } from './class-names.ts'

/** 数值是不是 spacing 刻度上的值（0.25 的倍数）：这种写法本身没错 */
function isSpacingValue(value: string): boolean {
  return /^\d+(?:\.\d+)?$/.test(value) && Number.isSafeInteger(Number(value) * 4)
}

/** 热区类名写错时的报错 */
export function hitAreaMessage(className: string): string {
  const head = `热区类名 ${className} 无效`
  const { axis, value } = parseHitArea(className) ?? { value: '' }
  if (axis && !['x', 'y'].includes(axis)) {
    return `${head}：方向只有 hit-x-*（左右）、hit-y-*（上下），四周用 hit-*`
  }

  if (isSpacingValue(value)) {
    // 写法没错却生成不出来：多半是 CSS 入口没有引入本包
    return `${head}：Tailwind 生成不出这个类，检查 CSS 入口有没有引入 @ruleo/tailwind-utilities`
  }
  const prefix = axis ? `hit-${axis}` : 'hit'
  return `${head}：数值的写法同 padding / margin（p-*、m-*），如 ${prefix}-2、${prefix}-[10px]`
}

/** 多语言图片类名写错时的报错：多半是名字写错，或者新加了图还没重新生成 */
export function i18nImageMessage(className: string): string {
  return `多语言图片类名 ${className} 无效：bg-i18n- 后面写图片目录 <语言>/ 下的文件名（不含扩展名，子目录用 - 连接），可用的名字见生成的 i18n-images.css；新加的图片在 pnpm dev 运行时自动生成，没开 dev 时运行一次 pnpm dev 或 pnpm build`
}

function messageFor(className: string): string | undefined {
  if (isHitAreaClass(className)) return hitAreaMessage(className)
  if (isI18nImageClass(className)) return i18nImageMessage(className)
  return undefined
}

/** 包装 no-unknown-classes：热区和多语言图片类名的报错换成具体提示，其余原样转发 */
export function withClassMessages(rule: Rule.RuleModule): Rule.RuleModule {
  return {
    ...rule,
    create(context) {
      const report = (descriptor: Rule.ReportDescriptor): void => {
        const className = (descriptor.data as { className?: unknown } | undefined)?.className
        const message = typeof className === 'string' ? messageFor(className) : undefined
        if (message === undefined) {
          context.report(descriptor)
          return
        }
        // 去掉插件的 messageId：ESLint 只在没有 messageId 时才用 message
        context.report({
          ...descriptor,
          messageId: undefined,
          message,
        } as Rule.ReportDescriptor)
      }
      return rule.create(Object.create(context, { report: { value: report } }) as Rule.RuleContext)
    },
  }
}
