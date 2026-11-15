---
aside: false
outline: false
---

<script setup lang="ts">
import { data } from '../.vitepress/loaders/packages.data.ts'
import PackagesPage from '../.vitepress/components/packages/PackagesPage.vue'
</script>

# Packages

团队发布在 GitLab 包注册表中的 npm 包。

<PackagesPage :data="data" />
