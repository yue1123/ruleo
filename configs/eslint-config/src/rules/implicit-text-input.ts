/**
 * 让 vuejs-accessibility/form-control-has-label 也检查没写 `type` 的 `<input>`。
 *
 * 浏览器把没写 `type`（或写成空的）的 `<input>` 当成 `type="text"`，插件却遇到它就跳过（见插件的
 * dist/rules/form-control-has-label.js），最常见的 `<input v-model="x" />` 缺标签时查不出来。
 * 这里把这样的元素换成带 `type="text"` 的样子再交给插件，有没有标签仍由插件判断，报错文字和位置不变。
 * 写了 `v-bind="对象"` 的不管：`type` 和标签都可能在对象里，从模板上看不出来。
 */

import type { Rule, SourceCode } from 'eslint'

/** `type="text"` 或 `:type="x"`、`v-bind="对象"`，只写了用到的字段 */
type Attribute =
  | {
      directive: true
      key: { name: { name: string }; argument: { type: string; name?: string } | null }
    }
  | { directive: false; key: { name: string }; value: { value: string } | null }

interface TemplateElement {
  name: string
  startTag: { attributes: Attribute[] }
}

type TemplateVisitor = Record<string, ((node: TemplateElement) => void) | undefined>

interface VueParserServices {
  defineTemplateBodyVisitor?: (template: TemplateVisitor, script?: unknown) => Rule.RuleListener
}

/** 静态写了值的 `type`、`:type`，或者可能带着 `type` 的 `v-bind="对象"` */
function canHaveType(attribute: Attribute): boolean {
  if (!attribute.directive) return attribute.key.name === 'type' && Boolean(attribute.value?.value)
  if (attribute.key.name.name !== 'bind') return false
  const { argument } = attribute.key
  return argument === null || (argument.type === 'VIdentifier' && argument.name === 'type')
}

function asTextInput(node: TemplateElement): TemplateElement {
  const { startTag } = node
  if (node.name !== 'input' || startTag.attributes.some((item) => canHaveType(item))) return node
  const type: Attribute = { directive: false, key: { name: 'type' }, value: { value: 'text' } }
  // 只换 startTag，其余（位置、父元素）沿用原来的节点
  return Object.create(node, {
    startTag: { value: { ...startTag, attributes: [type, ...startTag.attributes] } },
  }) as TemplateElement
}

/** 包装 form-control-has-label：没写 type 的 input 按 type="text" 检查 */
export function withImplicitTextInput(rule: Rule.RuleModule): Rule.RuleModule {
  return {
    ...rule,
    create(context) {
      const services = context.sourceCode.parserServices as VueParserServices
      const define = services.defineTemplateBodyVisitor
      if (define === undefined) return rule.create(context)
      const defineTemplateBodyVisitor: typeof define = (template, script) =>
        define({ ...template, VElement: (node) => template.VElement?.(asTextInput(node)) }, script)
      const sourceCode = Object.create(context.sourceCode, {
        parserServices: { value: { ...services, defineTemplateBodyVisitor } },
      }) as SourceCode
      return rule.create(
        Object.create(context, { sourceCode: { value: sourceCode } }) as Rule.RuleContext,
      )
    },
  }
}
