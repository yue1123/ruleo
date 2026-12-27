---
aside: false
outline: false
---

<script setup lang="ts">
import { data } from '../.vitepress/loaders/packages.data.ts'
import PackagesPage from '../.vitepress/components/packages/PackagesPage.vue'
</script>

# Packages

ruleo 发布到 npm 的包。

<PackagesPage :data="data" />
