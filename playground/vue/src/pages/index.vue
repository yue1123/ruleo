<template>
  <main class="flex flex-col gap-3 text-sm">
    <h1 class="text-xl font-semibold">调试用的 Vue 应用</h1>
    <p>
      路由由 vite.config.ts 里的 conventions({ fileRoutes: true }) 按 src/pages/
      的目录结构生成：不在 components/ 里的 .vue 都是页面，页面拆出来的组件放在旁边的 components/
      目录。路由名是大驼峰（/users/[id] → UsersId），跳转都按 name
      写，名字写错时类型检查会报错（按路径字符串跳转不检查）。
    </p>
    <ul class="list-disc pl-5">
      <li>
        <RouterLink class="text-blue-600" :to="{ name: 'Tailwind' }">热区和多语言图片</RouterLink>
      </li>
      <li><RouterLink class="text-blue-600" :to="{ name: 'Users' }">用户列表和详情</RouterLink></li>
      <li><RouterLink class="text-blue-600" :to="{ name: 'Frame' }">逐帧调度</RouterLink></li>
    </ul>
  </main>
</template>
