/** 自定义规则读 `.vue` 模板用的：vue-eslint-parser 把模板挂在 Program 上 */

import type { AST, Rule } from 'eslint'

export interface TemplateNode {
  type: string
  rawName?: string
  children?: TemplateNode[]
  startTag?: { loc: AST.SourceLocation }
}

type ProgramNode = Parameters<NonNullable<Rule.RuleListener['Program']>>[0]

export function templateOf(program: ProgramNode): TemplateNode | undefined {
  return (program as unknown as { templateBody?: TemplateNode | null }).templateBody ?? undefined
}

/** 整个文件的问题报在 `<template>` 那一行，没有模板时报在第一行 */
export function templateLocation(
  program: ProgramNode,
): AST.SourceLocation | { line: number; column: number } {
  return templateOf(program)?.startTag?.loc ?? { line: 1, column: 0 }
}
