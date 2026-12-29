<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'

export type HalfDaySession = 'First half' | 'Second half'

// "Half day" for a single-day leave, with First half (morning) or Second half
// (afternoon). Today and tomorrow included. Hidden unless +available+.
defineProps<{ available: boolean }>()
const halfDay = defineModel<boolean>('halfDay', { required: true })
const session = defineModel<HalfDaySession>('session', { required: true })

const SESSIONS: { value: HalfDaySession; hint: string; icon: typeof Sun }[] = [
  { value: 'First half', hint: 'Morning', icon: Sun },
  { value: 'Second half', hint: 'Afternoon', icon: Moon },
]
</script>

<template>
  <div v-if="available" class="space-y-2" data-half-day>
    <label class="flex items-center gap-2.5 cursor-pointer w-fit">
      <input v-model="halfDay" type="checkbox" class="rounded border-slate-300 text-[#1989d9] focus:ring-[#1989d9]" />
      <span class="text-sm font-medium text-slate-700 dark:text-slate-200">Half day</span>
    </label>
    <div v-if="halfDay" class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Which half">
      <button
        v-for="s in SESSIONS" :key="s.value"
        type="button" role="radio" :aria-checked="session === s.value" :data-session="s.value"
        class="flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer"
        :class="session === s.value
          ? 'border-[#1989d9] bg-[#1989d9]/10 text-[#0e6db3] dark:text-sky-300'
          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'"
        @click="session = s.value"
      >
        <component :is="s.icon" class="w-4 h-4 shrink-0" />
        <span class="min-w-0">
          <span class="block text-xs font-bold">{{ s.value }}</span>
          <span class="block text-[11px] opacity-75">{{ s.hint }}</span>
        </span>
      </button>
    </div>
  </div>
</template>
