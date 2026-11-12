/**
 * 分层依赖规则（单向依赖，从上到下）：
 *
 *   router → pages → components → hooks → api / stores → types / utils
 *
 * 违反规则时 `pnpm depcheck` 会失败，报错信息里写明了应该怎么改。
 */
const layer = (name) => `^src/${name}/`

function forbid(from, to, comment) {
  return {
    name: `${from}-not-to-${to.join('-')}`,
    severity: 'error',
    comment,
    from: { path: layer(from) },
    to: { path: `^src/(${to.join('|')})/` },
  }
}

module.exports = {
  forbidden: [
    forbid(
      'pages',
      ['router'],
      'pages 不能引用 router。跳转请用 react-router 的 useNavigate / Link。',
    ),
    forbid(
      'components',
      ['pages', 'router'],
      'components 不能引用 pages / router。需要页面级数据请由 page 通过 props 传入。',
    ),
    forbid(
      'components',
      ['api'],
      'components 不能直接调用 api。请在 hooks/ 中封装成 useXxx，再在组件里使用。',
    ),
    forbid(
      'hooks',
      ['pages', 'router', 'components'],
      'hooks 不能引用 UI 层（pages / components / router）。',
    ),
    forbid(
      'api',
      ['pages', 'router', 'components', 'hooks', 'stores'],
      'api 只做请求和数据转换，只能依赖 types / utils。',
    ),
    forbid(
      'stores',
      ['pages', 'router', 'components', 'hooks', 'api'],
      'stores 只放客户端 UI 状态，只能依赖 types / utils。服务端数据请用 hooks + TanStack Query。',
    ),
    forbid(
      'utils',
      ['pages', 'router', 'components', 'hooks', 'api', 'stores'],
      'utils 必须是纯函数，只能依赖 types。',
    ),
    forbid(
      'types',
      ['pages', 'router', 'components', 'hooks', 'api', 'stores', 'utils'],
      'types 只放类型定义，不能依赖其他层。',
    ),
    {
      name: 'no-circular',
      severity: 'error',
      comment: '存在循环依赖，请把共同依赖的部分抽到更低的层。',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: String.raw`\.test\.tsx?$` },
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
}
