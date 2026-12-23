<script setup lang="ts">
import { ref } from 'vue'

import { useCreateUser } from '@/composables/useUsers'

const { mutate: create, isPending: isCreating } = useCreateUser()

const newName = ref('')
function submit(): void {
  const name = newName.value.trim()
  if (!name) return
  create(name, {
    onSuccess: () => {
      newName.value = ''
    },
  })
}
</script>

<template>
  <form class="flex gap-2 text-sm" @submit.prevent="submit">
    <input
      v-model="newName"
      class="flex-1 rounded-sm border px-2 py-1"
      placeholder="新用户的名字"
      aria-label="新用户的名字"
    />
    <button class="rounded-sm border px-2 py-1" :disabled="isCreating" type="submit">添加</button>
  </form>
</template>
