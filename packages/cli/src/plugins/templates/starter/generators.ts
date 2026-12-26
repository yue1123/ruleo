/**
 * 骨架里的 generators.json 和 generators/：页面、组件、hook，都带测试，各有 Vue 和 React 两个版本，按目标包的依赖选。
 * 写法见 docs/cli/reference.md#generators-json；目录和 @ruleo/depcruise-config 的分层一致
 */

/** 用 / 分隔的几段 kebab-case；动态参数写成 [id]。每段之间的分隔符是必须的，长名字不会卡住 */
const ROUTE_SEGMENT = String.raw`(?:[a-z0-9]+(?:-[a-z0-9]+)*|\[[a-z][a-zA-Z0-9]*\])`

export const GENERATORS = {
  page: {
    description: '新建一个页面和它的测试，路由按目录自动生成',
    name: {
      description: '访问路径，不带开头的 /；动态参数写成 [id]，如 users/[id]',
      example: 'users',
      pattern: `${ROUTE_SEGMENT}(?:/${ROUTE_SEGMENT})*`,
    },
    options: { title: { description: '页面标题', required: true } },
    frameworks: { vue: 'generators/page/vue', react: 'generators/page/react' },
  },
  component: {
    description: '新建一个可复用的组件和它的测试，放在 src/components/<组件名>/',
    name: {
      description: '组件名，大驼峰',
      example: 'UserCard',
      pattern: '[A-Z][a-zA-Z0-9]*',
    },
    frameworks: { vue: 'generators/component/vue', react: 'generators/component/react' },
  },
  hook: {
    description:
      '新建一个 hook 和它的测试：Vue 是 src/composables/ 的组合式函数，React 是 src/hooks/ 的 hook',
    name: {
      description: '函数名，以 use 开头',
      example: 'useCounter',
      pattern: 'use[A-Z][a-zA-Z0-9]*',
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
  'page/vue/src/pages/__path__/__tests__/index.test.ts.template': `import { it, expect } from 'vitest'
import { mount } from '@vue/test-utils'

import Page from '../index.vue'

it('显示标题', () => {
  expect(mount(Page).get('h1').text()).not.toBe('')
})
`,
  'page/react/src/pages/__path__/index.tsx.template': `export function Component() {
  return (
    <main>
      <h1><%= title %></h1>
    </main>
  )
}
`,
  'page/react/src/pages/__path__/__tests__/index.test.tsx.template': `import { it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'

import { Component } from '../index'

it('显示标题', () => {
  render(<Component />)
  expect(screen.getByRole('heading').textContent).not.toBe('')
})
`,
  'component/vue/src/components/__name__/index.vue.template': `<script setup lang="ts">
// 文件都叫 index.vue，写上名字，Vue 的警告和开发工具里才认得出是哪个组件
defineOptions({ name: '<%= name %>' })

const { title } = defineProps<{ title: string }>()
</script>

<template>
  <section>
    <h2>{{ title }}</h2>
    <slot />
  </section>
</template>
`,
  'component/vue/src/components/__name__/__tests__/index.test.ts.template': `import { it, expect } from 'vitest'
import { mount } from '@vue/test-utils'

import <%= name %> from '../index.vue'

it('显示标题和内容', () => {
  const wrapper = mount(<%= name %>, { props: { title: '标题' }, slots: { default: '内容' } })
  expect(wrapper.get('h2').text()).toBe('标题')
  expect(wrapper.text()).toContain('内容')
})
`,
  'component/react/src/components/__name__/index.tsx.template': `import type { ReactNode } from 'react'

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
  'component/react/src/components/__name__/__tests__/index.test.tsx.template': `import { it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'

import { <%= name %> } from '../index'

it('显示标题和内容', () => {
  render(<<%= name %> title="标题">内容</<%= name %>>)
  expect(screen.getByRole('heading').textContent).toBe('标题')
  expect(screen.getByText('内容')).toBeTruthy()
})
`,
  'hook/vue/src/composables/__name__.ts.template': `import { ref, readonly } from 'vue'

export function <%= name %>(initial = 0) {
  const value = ref(initial)

  function update(next: number): void {
    value.value = next
  }

  return { value: readonly(value), update }
}
`,
  'hook/vue/src/composables/__tests__/__name__.test.ts.template': `import { it, expect } from 'vitest'

import { <%= name %> } from '../<%= name %>'

it('update 之后是新的值', () => {
  const { value, update } = <%= name %>(1)
  update(2)
  expect(value.value).toBe(2)
})
`,
  'hook/react/src/hooks/__name__.ts.template': `import { useState, useCallback } from 'react'

export function <%= name %>(initial = 0) {
  const [value, setValue] = useState(initial)

  const update = useCallback((next: number): void => {
    setValue(next)
  }, [])

  return { value, update }
}
`,
  'hook/react/src/hooks/__tests__/__name__.test.ts.template': `import { it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'

import { <%= name %> } from '../<%= name %>'

it('update 之后是新的值', () => {
  const { result } = renderHook(() => <%= name %>(1))
  act(() => {
    result.current.update(2)
  })
  expect(result.current.value).toBe(2)
})
`,
}
