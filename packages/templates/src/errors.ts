/** 使用方能自己修复的错误：第一行是一句完整的修改方法，CLI 只打印 message，不打印堆栈 */
export class TemplateError extends Error {
  override name = 'TemplateError'
}
