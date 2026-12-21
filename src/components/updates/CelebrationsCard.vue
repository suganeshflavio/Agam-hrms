<script setup lang="ts">
import { computed } from 'vue'
import { Cake, PartyPopper } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery } from '@/redux/vueAdapter'
import type { Celebration } from '@/types/hrms'
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue'

// Birthdays and work anniversaries today and in the next 7 days, for everyone.
const { data: celebrations, isLoading } = useApiQuery<Celebration[]>(hrmsApi.endpoints.getCelebrations)
const today = computed(() => (celebrations.value || []).filter((c) => c.isToday))
const upcoming = computed(() => (celebrations.value || []).filter((c) => !c.isToday))

const when = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`)
  const days = Math.round((d.getTime() - new Date(new Date().toDateString()).getTime()) / 864e5)
  if (days === 1) return 'Tomorrow'
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}
const label = (c: Celebration) =>
  c.occasion === 'Birthday' ? 'Birthday' : `${c.years} year${c.years === 1 ? '' : 's'} at the company`
</script>

<template>
  <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden" data-section="celebrations">
    <div class="p-4 sm:p-5 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800">
      <div class="w-10 h-10 rounded-2xl bg-pink-500/10 text-pink-600 flex items-center justify-center shrink-0"><PartyPopper class="w-5 h-5" /></div>
      <div>
        <h2 class="text-base font-bold text-slate-900 dark:text-white">Celebrations</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400">Birthdays and work anniversaries this week</p>
      </div>
    </div>

    <div v-if="isLoading && !celebrations" class="p-6 text-center text-sm text-slate-400">Loading…</div>
    <p v-else-if="!celebrations?.length" class="p-6 text-center text-sm text-slate-400">No birthdays or anniversaries this week.</p>
    <div v-else class="p-4 sm:p-5 space-y-4">
      <ul v-if="today.length" class="space-y-2">
        <li
          v-for="c in today" :key="`${c.employeeId}-${c.occasion}`"
          class="flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-pink-50 to-amber-50 dark:from-pink-950/30 dark:to-amber-950/20 border border-pink-100 dark:border-pink-900/40"
          :data-celebration="c.employeeId"
        >
          <EmployeeAvatar :url="c.avatarUrl" :name="c.employeeName" size="w-10 h-10 text-sm" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-bold text-slate-900 dark:text-white truncate">{{ c.isMe ? 'You' : c.employeeName }}</p>
            <p class="text-xs text-slate-600 dark:text-slate-300 truncate">{{ label(c) }} · today 🎉</p>
          </div>
          <Cake v-if="c.occasion === 'Birthday'" class="w-5 h-5 text-pink-500 shrink-0" />
          <PartyPopper v-else class="w-5 h-5 text-amber-500 shrink-0" />
        </li>
      </ul>
      <div v-if="upcoming.length">
        <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2">Coming up</p>
        <ul class="divide-y divide-slate-100 dark:divide-slate-800">
          <li v-for="c in upcoming" :key="`${c.employeeId}-${c.occasion}`" class="py-2 flex items-center gap-3" :data-celebration="c.employeeId">
            <EmployeeAvatar :url="c.avatarUrl" :name="c.employeeName" size="w-8 h-8 text-[11px]" />
            <div class="min-w-0 flex-1">
              <p class="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{{ c.isMe ? 'You' : c.employeeName }}</p>
              <p class="text-[11px] text-slate-500 truncate">{{ label(c) }} · {{ c.department }}</p>
            </div>
            <span class="text-[11px] font-semibold text-slate-500 shrink-0">{{ when(c.date) }}</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>
