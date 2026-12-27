/** 查模板仓库最新的提交并记下。@ruleo/templates 加载要几十毫秒，只有真的去查时才走到这里 */

import { checkSource } from '@ruleo/templates'

import type { Io } from '../io.ts'
import type { TemplateQuery, TemplateStatus } from '../../api/context.ts'

import { isInteractive } from '../io.ts'
import { hasPassword } from './template-notice.ts'
import { keyOf, recordTemplateStatus } from './template-state.ts'

/** 网络不通时 git 会一直等，不陪它等（毫秒） */
const TIME_LIMIT = 30_000

export async function queryTemplate(query: TemplateQuery, io: Io): Promise<TemplateStatus> {
  const { source, ref, from } = query
  const status = await checkSource(source, {
    from,
    ref,
    cwd: io.cwd,
    signal: AbortSignal.any([io.signal, AbortSignal.timeout(TIME_LIMIT)]),
    isUnattended: !isInteractive(io),
  })
  if (!hasPassword(source)) {
    try {
      await recordTemplateStatus(keyOf(query), status)
    } catch {
      // 记不下来（家目录只读、磁盘满了）不影响这次的结果，下次再记
    }
  }
  return status
}
