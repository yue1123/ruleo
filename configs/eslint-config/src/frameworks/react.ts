import type { ESLint } from 'eslint'

import type { Rules, Config } from '../types.ts'

import { GLOB_JSX, GLOB_TSX } from '../globs.ts'
import { pluginReactHooks, pluginEslintReact } from '../modules.ts'

/**
 * React 规则：
 * - eslint-plugin-react-hooks（官方，含 React Compiler 规则）——oxlint 原生支持，会被 oxlint 接管
 * - @eslint-react recommended-typescript（不需要类型信息），并关闭与 react-hooks 重复的规则
 *
 * @eslint-react 自带的 `disable-conflict-eslint-plugin-react-hooks` 方向相反（关掉官方 react-hooks），
 * 这里用它的规则清单反推：保留官方 react-hooks（oxlint 原生执行），关掉 @eslint-react 的同名规则。
 *
 */
export function react(): Config[] {
  const files = [GLOB_JSX, GLOB_TSX]
  return [
    {
      name: 'ruleo/react/hooks',
      files,
      // eslint-plugin-react-hooks 自带的类型与 ESLint.Plugin 不兼容（插件自身的类型问题）
      plugins: { 'react-hooks': pluginReactHooks as unknown as ESLint.Plugin },
      rules: {
        ...pluginReactHooks.configs.flat['recommended-latest'].rules,
        // 这两条只校验 React Compiler 的配置项（本项目未使用），oxlint 也不支持；
        // 它们会在 ESLint 中完整运行一次编译器，占 ESLint 总耗时约一半
        'react-hooks/config': 'off',
        'react-hooks/gating': 'off',
      },
    },
    {
      ...pluginEslintReact.configs['recommended-typescript'],
      name: 'ruleo/react/eslint-react',
      files,
    },
    {
      name: 'ruleo/react/disable-duplicate-hooks',
      files,
      rules: duplicateHookRulesOff(),
    },
  ]
}

function duplicateHookRulesOff(): Rules {
  const conflicts =
    pluginEslintReact.configs['disable-conflict-eslint-plugin-react-hooks'].rules ?? {}
  return Object.fromEntries(
    Object.keys(conflicts).map((rule) => [rule.replace(/^react-hooks\//, '@eslint-react/'), 'off']),
  )
}
