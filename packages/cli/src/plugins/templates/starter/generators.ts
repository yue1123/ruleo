/**
 * 骨架里的 generators.json 和 generators/：页面、组件、hook，各有 Vue 和 React 两个版本，按目标包的依赖选。
 * 写法见 docs/cli/reference.md#generators-json；目录和 @ruleo/depcruise-config 的分层一致
 */

/** 用 / 分隔的几段 kebab-case；动态参数写成 [id]。每段之间的分隔符是必须的，长名字不会卡住 */
const ROUTE_SEGMENT = String.raw`(?:[a-z0-9]+(?:-[a-z0-9]+)*|\[[a-z][a-zA-Z0-9]*\])`
const FOLDERS = '(?:[a-z0-9]+(?:-[a-z0-9]+)*/)*'

export const GENERATORS = {
  page: {
    description: '新建一个页面，路由按目录自动生成',
    name: {
      description: '访问路径，不带开头的 /；动态参数写成 [id]，如 users/[id]',
      example: 'users',
      pattern: `${ROUTE_SEGMENT}(?:/${ROUTE_SEGMENT})*`,
    },
    options: { title: { description: '页面标题', required: true } },
    frameworks: { vue: 'generators/page/vue', react: 'generators/page/react' },
  },
  component: {
    description: '新建一个可复用的组件，放在 src/components/',
    name: {
      description: '组件名，大驼峰；要分目录时写在前面，如 users/UserCard',
      example: 'UserCard',
      pattern: `${FOLDERS}[A-Z][a-zA-Z0-9]*`,
    },
    frameworks: { vue: 'generators/component/vue', react: 'generators/component/react' },
  },
  hook: {
    description: '新建一个 hook：Vue 是 src/composables/ 的组合式函数，React 是 src/hooks/ 的 hook',
    name: {
      description: '函数名，以 use 开头',
      example: 'useCounter',
      pattern: `${FOLDERS}use[A-Z][a-zA-Z0-9]*`,
    },
    frameworks: { vue: 'generators/hook/vue', react: 'generators/hook/react' },
  },
}

/* eslint-disable unicorn/no-incorrect-template-string-interpolation -- 模板字符串里是 JSX，{变量} 是它的写法，不是漏了 $ 的插值 */

export const generatorFiles = {
  'page/vue/src/pages/__path__/index.vue.template': `<template>
  <main>
    <h1><%= title %></h1>
  </main>
</template>
`,
  'page/react/src/pages/__path__/index.tsx.template': `export function Component() {
  return (
    <main>
      <h1><%= title %></h1>
    </main>
  )
}
`,
  'component/vue/src/components/__path__.vue.template': `<script setup lang="ts">
const { title } = defineProps<{ title: string }>()
</script>

<template>
  <section>
    <h2>{{ title }}</h2>
    <slot />
  </section>
</template>
`,
  'component/react/src/components/__path__.tsx.template': `import type { ReactNode } from 'react'

interface <%= name %>Props {
  title: string
  children?: ReactNode
}

export function <%= name %>({ title, children }: <%= name %>Props) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  )
}
`,
  'hook/vue/src/composables/__path__.ts.template': `import { ref, readonly } from 'vue'

export function <%= name %>(initial = 0) {
  const value = ref(initial)

  function update(next: number): void {
    value.value = next
  }

  return { value: readonly(value), update }
}
`,
  'hook/react/src/hooks/__path__.ts.template': `import { useState, useCallback } from 'react'

export function <%= name %>(initial = 0) {
  const [value, setValue] = useState(initial)

  const update = useCallback((next: number): void => {
    setValue(next)
  }, [])

  return { value, update }
}
`,
}
