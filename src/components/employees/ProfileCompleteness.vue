<script setup lang="ts">
import { computed, ref } from 'vue'
import { CheckCircle2, ChevronDown, CircleDashed } from '@lucide/vue'
import type { Employee } from '@/types/hrms'

// Profile completeness (Meeting 30 Dec): how much of the employee's profile
// is filled in, and what is still missing. Each item counts equally.
const props = defineProps<{ employee: Employee; isSelf?: boolean }>()
const emit = defineEmits<{ go: [tab: string] }>()

const filled = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== '' && String(v) !== '—')
const items = computed(() => {
  const e = props.employee
  const contact = typeof e.emergencyContact === 'object' ? e.emergencyContact : null
  const a = e.addressDetails || {}
  return [
    { label: 'Profile photo', done: filled(e.avatarUrl), tab: 'overview' },
    { label: 'Date of birth', done: filled(e.dateOfBirth), tab: 'personal' },
    { label: 'Gender', done: filled(e.gender), tab: 'personal' },
    { label: 'Marital status', done: filled(e.maritalStatus), tab: 'personal' },
    { label: 'Mobile phone', done: filled(e.phone), tab: 'personal' },
    { label: 'Personal email', done: filled(e.personalEmail), tab: 'personal' },
    { label: 'Address', done: filled(a.line || e.address) && filled(a.city), tab: 'personal' },
    { label: 'Emergency contact', done: filled(contact?.name) && filled(contact?.phone), tab: 'personal' },
    { label: 'Bank account', done: filled(e.bankDetails?.bankName) && filled(e.bankDetails?.accountNumber), tab: 'compensation' },
    { label: 'PAN', done: filled(e.panNumber), tab: 'compensation' },
    { label: 'Education', done: filled(e.education), tab: 'personal' },
    { label: 'Documents', done: filled(e.documents), tab: 'documents' },
  ]
})
const percent = computed(() => Math.round((items.value.filter((i) => i.done).length / items.value.length) * 100))
const missing = computed(() => items.value.filter((i) => !i.done))
const tone = computed(() => (percent.value >= 90 ? 'bg-emerald-500' : percent.value >= 60 ? 'bg-amber-500' : 'bg-rose-500'))
const showMissing = ref(false)
</script>

<template>
  <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2" data-profile-completeness>
    <div class="flex items-center justify-between gap-3">
      <p class="text-xs font-bold text-slate-800 dark:text-slate-100">Profile completeness</p>
      <p class="text-sm font-extrabold text-slate-900 dark:text-white" data-percent>{{ percent }}%</p>
    </div>
    <div class="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
      <div class="h-full rounded-full transition-all" :class="tone" :style="{ width: `${percent}%` }"></div>
    </div>
    <button
      v-if="missing.length" type="button" class="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#1989d9]"
      @click="showMissing = !showMissing"
    >
      {{ missing.length }} item{{ missing.length === 1 ? '' : 's' }} missing
      <ChevronDown class="w-3.5 h-3.5 transition-transform" :class="showMissing ? 'rotate-180' : ''" />
    </button>
    <p v-else class="flex items-center gap-1 text-[11px] font-semibold text-emerald-600"><CheckCircle2 class="w-3.5 h-3.5" /> Everything is filled in</p>
    <ul v-if="showMissing" class="grid grid-cols-1 sm:grid-cols-2 gap-1">
      <li v-for="m in missing" :key="m.label">
        <button type="button" class="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 hover:text-[#1989d9]" @click="emit('go', m.tab)">
          <CircleDashed class="w-3.5 h-3.5 text-slate-400" /> {{ m.label }}
        </button>
      </li>
    </ul>
    <p v-if="showMissing && isSelf" class="text-[10px] text-slate-400">Use “Request changes” on the Personal tab to add your details; HR approves them.</p>
  </div>
</template>
