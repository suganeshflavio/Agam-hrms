<script setup lang="ts">
import { ref } from 'vue'
import { RefreshCw } from '@lucide/vue'
import { API_TAGS, hrmsApi, type ApiTag } from '@/redux/api/hrmsApi'
import { store } from '@/redux/store'

// Reloads data from the server. Without +tags+ it refreshes everything on screen
// (only queries currently shown are fetched again).
const props = withDefaults(defineProps<{ tags?: readonly ApiTag[]; label?: string; compact?: boolean }>(), {
  tags: () => API_TAGS,
  label: '',
  compact: false,
})
const emit = defineEmits<{ refreshed: [] }>()

const spinning = ref(false)
const refresh = () => {
  if (spinning.value) return
  spinning.value = true
  store.dispatch(hrmsApi.util.invalidateTags([...props.tags]))
  emit('refreshed')
  setTimeout(() => (spinning.value = false), 800)
}
</script>

<template>
  <button
    type="button" :title="label || 'Refresh'" :aria-label="label || 'Refresh'" :disabled="spinning" data-refresh
    class="inline-flex items-center gap-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors disabled:cursor-wait"
    :class="compact
      ? 'p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
      : 'px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'"
    @click="refresh"
  >
    <RefreshCw class="w-4 h-4" :class="spinning ? 'animate-spin' : ''" />
    <span v-if="label && !compact">{{ label }}</span>
  </button>
</template>
