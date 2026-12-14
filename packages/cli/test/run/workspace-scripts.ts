/**
 * 本仓库写这个测试时的脚本清单（13 个包、89 个脚本），写死在这里：搜索的期望按它定，不随仓库的脚本增减而变。
 * 由原型从各包的 package.json 读出来，顺序和 workspace.packages() 一样（根目录第一，其余按目录排序）。
 */

import type { ScriptEntry } from '../../src/plugins/run/search.ts'

const PACKAGES: { dir: string; name: string; scripts: Record<string, string> }[] = [
  {
    dir: '.',
    name: 'my-cli',
    scripts: {
      prepare: 'lefthook install',
      dev: 'turbo run dev',
      build: 'turbo run build',
      lint: 'turbo run lint',
      typecheck: 'turbo run typecheck',
      test: 'turbo run test',
      depcheck: 'turbo run depcheck',
      knip: 'knip',
      'turbo:check': 'ruleo turbo-discover --check',
      'turbo:discover': 'ruleo turbo-discover',
      verify:
        'turbo run typecheck lint depcheck knip test turbo:check --continue --output-logs=errors-only',
      format: 'prettier --write .',
      'lint:fix': 'turbo run lint:fix',
      'lint:inspect': 'config-inspector --config playground/react/eslint.config.ts',
      'docs:dev': 'pnpm --filter @ruleo/docs docs:dev',
      'docs:build': 'pnpm --filter @ruleo/docs build',
      'lint:inspect:all': 'config-inspector --config configs/eslint-config/scripts/full.config.ts',
    },
  },
  {
    dir: 'configs/depcruise-config',
    name: '@ruleo/depcruise-config',
    scripts: {
      build: 'tsdown',
      prepack: 'tsdown',
      typecheck: 'tsc -p tsconfig.json',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'configs/eslint-config',
    name: '@ruleo/eslint-config',
    scripts: {
      build: 'tsdown',
      prepack: 'tsdown',
      typecheck: 'tsc -p tsconfig.json && tsc -p test/fixtures/tsconfig.json',
      lint: "oxlint --deny-warnings --ignore-pattern 'test/fixtures/**' && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
      'lint:fix':
        "oxlint --fix --ignore-pattern 'test/fixtures/**' && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content",
      test: 'vitest run',
      typegen: 'node scripts/typegen.ts',
    },
  },
  {
    dir: 'configs/lefthook-config',
    name: '@ruleo/lefthook-config',
    scripts: {
      typecheck: 'tsc -p tsconfig.json',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'configs/stylelint-config',
    name: '@ruleo/stylelint-config',
    scripts: {
      build: 'tsdown',
      prepack: 'tsdown',
      typecheck: 'tsc -p tsconfig.json',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'configs/vite-config',
    name: '@ruleo/vite-config',
    scripts: {
      build: 'tsdown',
      prepack: 'tsdown',
      typecheck: 'tsc -p tsconfig.json',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'docs',
    name: '@ruleo/docs',
    scripts: {
      'docs:dev': 'vitepress dev',
      build: 'vitepress build',
      preview: 'vitepress preview',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      typecheck: 'vue-tsc -p tsconfig.json && tsc -p tsconfig.node.json',
    },
  },
  {
    dir: 'packages/cli',
    name: '@ruleo/cli',
    scripts: {
      build: 'tsdown',
      prepack: 'tsdown',
      typecheck: 'tsc -p tsconfig.json',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'packages/create',
    name: '@ruleo/create',
    scripts: {
      build: 'tsdown',
      prepack: 'tsdown',
      typecheck: 'tsc -p tsconfig.json',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'packages/frame',
    name: '@ruleo/frame',
    scripts: {
      build: 'tsdown',
      prepack: 'tsdown',
      typecheck: 'tsc -p tsconfig.json && tsc -p tsconfig.node.json',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'packages/tailwind-utilities',
    name: '@ruleo/tailwind-utilities',
    scripts: {
      typecheck: 'tsc -p tsconfig.json',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      test: 'vitest run',
    },
  },
  {
    dir: 'playground/react',
    name: '@ruleo/playground-react',
    scripts: {
      dev: 'vite',
      build: 'pnpm typecheck && vite build',
      preview: 'vite preview',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      typecheck: 'tsc -p tsconfig.json && tsc -p tsconfig.node.json',
      test: 'vitest run',
      depcheck: 'depcruise src --config .dependency-cruiser.ts --output-type err-long',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
    },
  },
  {
    dir: 'playground/vue',
    name: '@ruleo/playground-vue',
    scripts: {
      dev: 'vite',
      build: 'pnpm typecheck && vite build',
      preview: 'vite preview',
      lint: 'oxlint --deny-warnings && eslint . --max-warnings 0 --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
      typecheck: 'vue-tsc -p tsconfig.json && tsc -p tsconfig.node.json',
      test: 'vitest run',
      depcheck: 'depcruise src --config .dependency-cruiser.ts --output-type err-long',
      'lint:fix':
        'oxlint --fix && eslint . --fix --cache --cache-location node_modules/.cache/eslint/ --cache-strategy content',
    },
  },
]

export const ENTRIES: ScriptEntry[] = PACKAGES.flatMap(({ dir, name, scripts }) =>
  Object.entries(scripts).map(([script, command]) => ({
    package: { name, dir, path: `/repo/${dir}`, isRoot: dir === '.' },
    script,
    command,
  })),
)
