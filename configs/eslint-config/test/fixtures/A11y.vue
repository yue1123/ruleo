<script setup lang="ts">
const emits = defineEmits<{ select: [] }>()
const avatar = '/avatar.png'
</script>

<!-- 无障碍规则（vuejs-accessibility），以及本包调整过选项的几条 -->
<template>
  <!-- expect: vuejs-accessibility/alt-text -->
  <img :src="avatar" />
  <img :src="avatar" alt="" />

  <!-- 没有语义的元素绑定点击：既不能用键盘触发，读屏软件也不知道它能点 -->
  <!-- expect: vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
  <div @click="emits('select')">选择</div>
  <button type="button" @click="emits('select')">选择</button>

  <!-- expect: vuejs-accessibility/mouse-events-have-key-events -->
  <button type="button" @mouseenter="emits('select')">预览</button>
  <button type="button" @mouseenter="emits('select')" @focus="emits('select')">预览</button>

  <!-- label-has-for 调整为「包住控件或写 for，满足其一」 -->
  <label>
    邮箱
    <input type="email" />
  </label>
  <label for="phone">电话</label>
  <input id="phone" type="tel" />
  <!-- expect: vuejs-accessibility/label-has-for -->
  <label>没有关联控件</label>

  <!-- expect: vuejs-accessibility/form-control-has-label -->
  <input type="search" />
  <input type="search" aria-label="搜索" />

  <!-- anchor-has-content 调整为也检查 RouterLink -->
  <!-- expect: vuejs-accessibility/anchor-has-content -->
  <RouterLink to="/users" />
  <RouterLink to="/users">用户</RouterLink>

  <!-- expect: vuejs-accessibility/iframe-has-title -->
  <iframe src="/embed" />
  <iframe src="/embed" title="嵌入的地图" />

  <!-- expect: vuejs-accessibility/tabindex-no-positive -->
  <span tabindex="1">跳到这里</span>
</template>
