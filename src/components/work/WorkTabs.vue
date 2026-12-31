<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { FolderKanban, ListTodo } from '@lucide/vue'
import { usePermissions } from '@/composables/usePermissions'

// "Projects & Tasks" is one menu: My Tasks and Projects are its two tabs.
const route = useRoute()
const { can, hasEmployeeProfile } = usePermissions()
const tabs = computed(() => [
  ...(hasEmployeeProfile.value ? [{ to: '/todos', label: 'My Tasks', icon: ListTodo }] : []),
  ...(can('projects') ? [{ to: '/projects', label: 'Projects', icon: FolderKanban }] : []),
])
const active = (to: string) => route.path.startsWith(to)
</script>

<template>
  <nav v-if="tabs.length > 1" class="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold" aria-label="Projects & Tasks" data-work-tabs>
    <RouterLink
      v-for="t in tabs" :key="t.to" :to="t.to"
      :class="['inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg', active(t.to) ? 'bg-white dark:bg-slate-900 text-[#0e6db3] dark:text-[#38a5e4] shadow-xs' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-200']"
      :aria-current="active(t.to) ? 'page' : undefined"
    >
      <component :is="t.icon" class="w-3.5 h-3.5" /> {{ t.label }}
    </RouterLink>
  </nav>
</template>
