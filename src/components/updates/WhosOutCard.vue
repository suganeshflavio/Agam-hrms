<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { UserMinus } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { WhosOut } from '@/types/hrms'
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue'

// Dashboard "Who's out" today: on leave, out of office / travelling / off sick,
// working from home or on duty. Visible to everyone; leave types are not shown.
const router = useRouter()
const { data, isLoading, error } = useApiQuery<WhosOut>(hrmsApi.endpoints.getWhosOut)
const people = computed(() => data.value?.people || [])
const counts = computed(() => {
  const out = people.value.filter((p) => ['leave', 'out_of_office', 'sick', 'travelling'].includes(p.kind)).length
  return { out, remote: people.value.length - out }
})
const CHIP: Record<string, string> = {
  leave: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  out_of_office: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950/50 dark:text-fuchsia-300',
  sick: 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300',
  travelling: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  wfh: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  on_duty: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300',
}
</script>

<template>
  <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden flex flex-col" data-section="whos-out">
    <div class="p-4 sm:p-5 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800">
      <div class="w-10 h-10 rounded-2xl bg-fuchsia-500/10 text-fuchsia-600 flex items-center justify-center shrink-0"><UserMinus class="w-5 h-5" /></div>
      <div class="min-w-0">
        <h2 class="text-base font-bold text-slate-900 dark:text-white">Who's out today</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          {{ counts.out }} away · {{ counts.remote }} remote<template v-if="data"> · {{ data.total }} people</template>
        </p>
      </div>
    </div>
    <p v-if="error" class="p-6 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || "Could not load who's out" }}</p>
    <p v-else-if="isLoading && !data" class="p-6 text-center text-sm text-slate-400">Loading…</p>
    <p v-else-if="!people.length" class="p-6 text-center text-sm text-slate-400">Everyone is in today.</p>
    <ul v-else class="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
      <li
        v-for="p in people" :key="p.employeeId" class="flex items-center gap-3 px-4 sm:px-5 py-2.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
        :data-out="p.kind" @click="router.push(`/employees/${p.employeeId}`)"
      >
        <EmployeeAvatar :url="p.avatarUrl" :name="p.employeeName" size="w-8 h-8 text-xs" rounded="rounded-full" />
        <div class="flex-1 min-w-0">
          <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{{ p.employeeName }}<span v-if="p.isMe" class="text-slate-400 font-normal"> (you)</span></p>
          <p class="text-[11px] text-slate-500 truncate">{{ p.note || p.designation }}</p>
        </div>
        <div class="text-right shrink-0">
          <span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold" :class="CHIP[p.kind]">{{ p.label }}</span>
          <p v-if="p.detail" class="text-[10px] text-slate-400 mt-0.5">{{ p.detail }}</p>
        </div>
      </li>
    </ul>
  </div>
</template>
