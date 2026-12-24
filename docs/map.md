---
layout: page
title: 地图
description: 用一张思维导图看清 ruleo 提供了什么：创建项目、命令行 ruleo、项目里的薄配置、共享包，以及它们之间的关系
---

<script setup lang="ts">
import { data } from './.vitepress/loaders/map.data.ts'
import RepositoryMap from './.vitepress/components/map/RepositoryMap.vue'
</script>

# 地图 {.visually-hidden}

<RepositoryMap :data="data" />
