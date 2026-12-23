<script setup lang="ts">
import { withBase } from 'vitepress'
import IconOxc from '~icons/simple-icons/oxc'
import IconVite from '~icons/simple-icons/vite'
import IconESLint from '~icons/simple-icons/eslint'
import IconVitest from '~icons/simple-icons/vitest'
import IconHierarchy from '~icons/tabler/hierarchy-2'
import IconLefthook from '~icons/simple-icons/lefthook'
import IconPrettier from '~icons/simple-icons/prettier'
import IconStylelint from '~icons/simple-icons/stylelint'
import IconChevronRight from '~icons/tabler/chevron-right'
import IconTypeScript from '~icons/simple-icons/typescript'

import CommandBox from './CommandBox.vue'

/** 生成的项目里已经配好的工具 */
const TOOLS = [
  { name: 'TypeScript', icon: IconTypeScript },
  { name: 'oxlint', icon: IconOxc },
  { name: 'ESLint', icon: IconESLint },
  { name: 'Stylelint', icon: IconStylelint },
  { name: 'Prettier', icon: IconPrettier },
  { name: 'dependency-cruiser', icon: IconHierarchy },
  { name: 'Vite', icon: IconVite },
  { name: 'Vitest', icon: IconVitest },
  { name: 'lefthook', icon: IconLefthook },
]

const NEXT_STEPS = [
  {
    title: '已有项目也能接',
    text: '装依赖、写几份薄配置、加脚本，三步接入全部共享配置。',
    link: { text: '接入已有项目', href: '/guide/existing-project' },
  },
  {
    title: '每个选型都有记录',
    text: '为什么 oxlint 和 ESLint 分工、为什么分层检查不用 ESLint 规则，都写在架构决策里。',
    link: { text: '架构决策', href: '/design/decisions/' },
  },
  {
    title: '按条目查规则',
    text: '每条 lint 规则、依赖规则和构建约定，都有说明、正反例和改法。',
    link: { text: '参考', href: '/reference/' },
  },
]
</script>

<template>
  <section class="install" aria-labelledby="install-heading">
    <h2 id="install-heading" class="home-heading">一条命令。<br />整套工具。</h2>
    <p class="home-lead">
      create-ruleo
      从模板仓库拉取模板，下面这些工具在生成的项目里都已配好，规则放在共享包里集中维护。
    </p>

    <div class="toolbar">
      <CommandBox command="pnpm create @ruleo my-app --template vue-app --source <模板仓库地址>" />
      <ul class="tools" aria-label="已配好的工具">
        <li v-for="tool in TOOLS" :key="tool.name" class="tool">
          <component :is="tool.icon" class="tool-icon" aria-hidden="true" />
          {{ tool.name }}
        </li>
      </ul>
    </div>

    <ul class="steps">
      <li v-for="step in NEXT_STEPS" :key="step.title" class="step">
        <h3 class="step-title">{{ step.title }}</h3>
        <p class="step-text">{{ step.text }}</p>
        <a class="home-link" :href="withBase(step.link.href)">
          {{ step.link.text }}
          <IconChevronRight aria-hidden="true" />
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.install {
  padding: 128px var(--home-gutter) 128px;
}

/* 命令和工具列表一行，上下各一条细线 */
.toolbar {
  display: flex;
  gap: 32px;
  align-items: center;
  margin-top: 48px;
  padding: 24px 0;
  border-top: 1px solid var(--home-line);
  border-bottom: 1px solid var(--home-line);
}

.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tool {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  font-size: 14px;
  color: var(--vp-c-text-2);
}

.tool-icon {
  width: 16px;
  height: 16px;
  color: var(--vp-c-text-1);
}

/* 三列，列之间一条竖线 */
.steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 32px 32px 8px;
}

.step:first-child {
  padding-left: 0;
}

.step:last-child {
  padding-right: 0;
}

.step + .step {
  border-left: 1px solid var(--home-line);
}

.step-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  line-height: 26px;
  color: var(--vp-c-text-1);
}

.step-text {
  margin: 8px 0 20px;
  font-size: 14px;
  line-height: 1.65;
  color: var(--vp-c-text-2);
}

.step > .home-link {
  margin-top: auto;
}

@media (max-width: 959px) {
  .install {
    padding-top: 96px;
    padding-bottom: 96px;
  }

  .toolbar {
    flex-direction: column;
    align-items: flex-start;
  }
}

@media (max-width: 767px) {
  .steps {
    grid-template-columns: minmax(0, 1fr);
  }

  .step,
  .step:first-child,
  .step:last-child {
    padding: 28px 0;
  }

  .step + .step {
    border-top: 1px solid var(--home-line);
    border-left: none;
  }
}
</style>
