<script setup lang="ts">
// 特色卡片顶部的小插图：用文件树、终端、代码窗口示意每一点特色。报错文字取自共享包里真实的报错

/** 插图种类，和 HomeFeatures.vue 里的特色一一对应 */
export type VisualKind = 'agents' | 'layers' | 'error' | 'config' | 'speed' | 'hooks'

defineProps<{
  /** 画哪一种插图 */
  kind: VisualKind
}>()

/** Vue 预设的分层，从上往下（见 @ruleo/depcruise-config 的 frameworks/vue.ts） */
const LAYERS = ['router', 'views', 'components', 'composables', 'stores', 'api', 'types · utils']
</script>

<template>
  <div class="visual" aria-hidden="true">
    <div v-if="kind === 'agents'" class="window">
      <div class="bar">my-app</div>
      <div class="body">
        <div class="row"><span class="dir">my-app/</span></div>
        <div class="row">
          <span class="dim">├─</span><span class="accent">AGENTS.md</span>
          <span class="note">分层、报错、hooks 怎么用</span>
        </div>
        <div class="row">
          <span class="dim">├─</span><span>CLAUDE.md</span><span class="note">@AGENTS.md</span>
        </div>
        <div class="row"><span class="dim">├─</span><span>eslint.config.ts</span></div>
        <div class="row"><span class="dim">└─</span><span class="dir">src/</span></div>
      </div>
    </div>

    <div v-else-if="kind === 'layers'" class="layers">
      <template v-for="(layer, index) in LAYERS" :key="layer">
        <span v-if="index > 0" class="dim">→</span>
        <span class="chip" :style="{ '--index': index }">{{ layer }}</span>
      </template>
      <p class="caption">依赖只能从上往下</p>
    </div>

    <div v-else-if="kind === 'error'" class="window">
      <div class="bar">终端</div>
      <div class="body">
        <div class="row"><span class="dim">$</span><span>pnpm depcheck</span></div>
        <div class="row"><span class="danger">error</span><span>components-not-to-api:</span></div>
        <div class="row dim">src/components/UserCard/index.vue → src/api/user.ts</div>
        <div class="row wrap accent">
          components 不能直接调用 api。请在 composables/ 中封装成 useXxx……
        </div>
      </div>
    </div>

    <div v-else-if="kind === 'config'" class="window">
      <div class="bar">eslint.config.ts</div>
      <div class="body">
        <div class="row">
          <span class="keyword">import</span><span>{ defineConfig }</span
          ><span class="keyword">from</span><span class="string">'@ruleo/eslint-config'</span>
        </div>
        <div class="row">&nbsp;</div>
        <div class="row">
          <span class="keyword">export default</span><span>defineConfig({</span>
        </div>
        <div class="row indent">tsconfigRootDir: import.meta.dirname,</div>
        <div class="row indent">vue: <span class="keyword">true</span>,</div>
        <div class="row">})</div>
      </div>
    </div>

    <div v-else-if="kind === 'speed'" class="window">
      <div class="bar">pnpm lint</div>
      <div class="body meters">
        <div class="meter">
          <span>oxlint</span>
          <span class="track"><span class="fill" style="width: 18%" /></span>
          <span class="note">Rust 写的，先跑</span>
        </div>
        <div class="meter">
          <span>eslint</span>
          <span class="track"><span class="fill" style="width: 42%" /></span>
          <span class="note">带缓存，只查改过的</span>
        </div>
        <div class="row dim">每条规则只由一个工具执行，不重复检查</div>
      </div>
    </div>

    <div v-else-if="kind === 'hooks'" class="window">
      <div class="bar">终端</div>
      <div class="body">
        <div class="row"><span class="dim">$</span><span>git commit -m "update"</span></div>
        <div class="row"><span class="danger">✖</span><span>conventional-commits</span></div>
        <div class="row wrap accent">
          提交信息第一行需符合 Conventional Commits，例如：feat(web): 新增用户列表页
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 插图区：点阵底纹上放一个小窗口 */
.visual {
  display: grid;
  place-items: center;
  height: 220px;
  padding: 24px;
  border: 1px solid var(--home-line);
  background:
    radial-gradient(circle, var(--home-line) 1px, transparent 1.5px) 0 0 / 16px 16px,
    var(--home-panel);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 1.75;
  color: var(--vp-c-text-1);
}

.window {
  width: min(100%, 420px);
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg);
  box-shadow: 0 12px 32px -16px rgb(0 0 0 / 30%);
}

.bar {
  padding: 6px 12px;
  border-bottom: 1px solid var(--home-line);
  font-size: 10px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--vp-c-text-3);
}

.body {
  padding: 12px 14px;
}

.row {
  display: flex;
  gap: 8px;
  overflow: hidden;
  white-space: nowrap;
}

.row.wrap {
  display: block;
  white-space: normal;
}

/* 缩进的代码行里混着文字和高亮，不用 flex 的间距 */
.indent {
  display: block;
  padding-left: 2ch;
}

.dim {
  color: var(--vp-c-text-3);
}

.dir {
  color: var(--vp-c-text-2);
}

.note {
  margin-left: auto;
  padding-left: 12px;
  color: var(--vp-c-text-3);
}

.accent {
  color: var(--home-accent);
}

.danger {
  color: var(--vp-c-danger-1);
}

.keyword {
  color: var(--vp-c-purple-1);
}

.string {
  color: var(--vp-c-green-1);
}

/* 分层：一串标签，高亮依次往下走一遍 */
.layers {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 6px;
  align-items: center;
  justify-content: center;
  max-width: 400px;
}

.chip {
  padding: 2px 10px;
  border: 1px solid var(--vp-c-border);
  background: var(--vp-c-bg);
  animation: layer-step 4.2s ease-in-out infinite;
  animation-delay: calc(var(--index) * 0.45s);
}

@keyframes layer-step {
  0%,
  16%,
  100% {
    border-color: var(--vp-c-border);
    color: var(--vp-c-text-1);
  }

  6% {
    border-color: var(--home-accent);
    color: var(--home-accent);
  }
}

.caption {
  flex-basis: 100%;
  margin: 12px 0 0;
  font-size: 10px;
  letter-spacing: 0.12em;
  text-align: center;
  text-transform: uppercase;
  color: var(--vp-c-text-3);
}

/* 速度：两条进度条示意 oxlint 先跑、ESLint 跑其余的 */
.meters {
  display: grid;
  gap: 10px;
}

.meter {
  display: grid;
  grid-template-columns: 6ch minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
}

.meter .note {
  margin-left: 0;
  padding-left: 0;
}

.track {
  height: 6px;
  background: var(--vp-c-default-soft);
}

.fill {
  display: block;
  height: 100%;
  background: var(--home-accent);
}

@media (max-width: 520px) {
  .visual {
    padding: 16px;
    font-size: 11px;
  }

  .note {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chip {
    animation: none;
  }
}
</style>
