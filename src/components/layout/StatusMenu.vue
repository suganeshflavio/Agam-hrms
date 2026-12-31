<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ChevronDown, Circle } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useAppSelector } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import { refreshSession } from '@/services/sessionSync'
import type { WorkStatusCode } from '@/types/hrms'

// "Set status" in the top bar: Out of office, Do not disturb, ... with an
// optional note and an end time. Colleagues see it on the profile and in
// "Who's out" (out of office, travelling, off sick).
const user = useAppSelector((s) => s.auth.user)
const current = computed(() => user.value?.workStatus)
const [save, { isLoading: saving }] = useApiMutation(hrmsApi.endpoints.setMyStatus)

interface StatusOption { code: WorkStatusCode; label: string; dot: string }
const OPTIONS: StatusOption[] = [
  { code: 'out_of_office', label: 'Out of office', dot: 'text-violet-500' },
  { code: 'dnd', label: 'Do not disturb', dot: 'text-rose-500' },
  { code: 'in_meeting', label: 'In a meeting', dot: 'text-amber-500' },
  { code: 'on_break', label: 'On a break', dot: 'text-sky-500' },
  { code: 'travelling', label: 'Travelling', dot: 'text-indigo-500' },
  { code: 'sick', label: 'Off sick', dot: 'text-orange-500' },
]
const CLEAR_AFTER = [
  { value: '', label: "Don't clear" },
  { value: '30m', label: '30 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '4h', label: '4 hours' },
  { value: 'today', label: 'End of today' },
  { value: 'week', label: 'End of this week' },
  { value: 'custom', label: 'Pick a date & time' },
]

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const picked = ref<WorkStatusCode | ''>('')
const note = ref('')
const clearAfter = ref('')
const customUntil = ref('')
const error = ref('')

const dotOf = (code?: string) => OPTIONS.find((o) => o.code === code)?.dot || 'text-emerald-500'
const untilLabel = computed(() => {
  if (!current.value?.until) return ''
  const d = new Date(current.value.until)
  const sameDay = d.toDateString() === new Date().toDateString()
  return `until ${sameDay ? '' : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', '}${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
})

const toggle = () => {
  open.value = !open.value
  if (open.value) {
    picked.value = current.value?.code || ''
    note.value = current.value?.note || ''
    clearAfter.value = current.value?.until ? 'custom' : ''
    customUntil.value = current.value?.until ? current.value.until.slice(0, 16) : ''
    error.value = ''
  }
}
const untilIso = (): string | undefined => {
  const now = new Date()
  const add = (ms: number) => new Date(now.getTime() + ms).toISOString()
  switch (clearAfter.value) {
    case '30m': return add(30 * 60_000)
    case '1h': return add(60 * 60_000)
    case '4h': return add(4 * 60 * 60_000)
    case 'today': { const d = new Date(now); d.setHours(23, 59, 0, 0); return d.toISOString() }
    case 'week': { const d = new Date(now); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); d.setHours(23, 59, 0, 0); return d.toISOString() }
    case 'custom': return customUntil.value ? new Date(customUntil.value).toISOString() : undefined
    default: return undefined
  }
}
const apply = async (clear = false) => {
  error.value = ''
  if (!clear && !picked.value) return (error.value = 'Pick a status')
  if (!clear && clearAfter.value === 'custom' && !customUntil.value) return (error.value = 'Pick when it ends')
  const { error: err } = await save(clear ? { status: '' } : { status: picked.value, note: note.value.trim() || undefined, until: untilIso() })
  if (err) return (error.value = (err as ApiError).data || 'Could not set the status')
  await refreshSession()
  open.value = false
}
const onOutside = (e: MouseEvent) => {
  if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('mousedown', onOutside))
onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside))
</script>

<template>
  <div v-if="user?.employeeId" ref="root" class="relative" data-status-menu>
    <button
      type="button" :aria-expanded="open" aria-haspopup="dialog"
      class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 max-w-[220px]"
      :title="current ? [current.label, current.note, untilLabel].filter(Boolean).join(' · ') : 'Set a status'"
      @click="toggle"
    >
      <Circle class="w-2.5 h-2.5 shrink-0 fill-current" :class="dotOf(current?.code)" />
      <span class="truncate hidden sm:inline">{{ current?.label || 'Available' }}</span>
      <ChevronDown class="w-3.5 h-3.5 shrink-0 text-slate-400" />
    </button>

    <div
      v-if="open" role="dialog" aria-label="Set status"
      class="absolute right-0 z-40 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3 space-y-3"
    >
      <p class="text-xs font-bold text-slate-900 dark:text-white">Set your status</p>
      <div class="grid grid-cols-2 gap-1.5">
        <button
          v-for="o in OPTIONS" :key="o.code" type="button" :data-status="o.code"
          class="flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold text-left"
          :class="picked === o.code ? 'border-[#1989d9] bg-[#1989d9]/5 text-[#0e6db3] dark:text-sky-300' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'"
          @click="picked = o.code"
        >
          <Circle class="w-2.5 h-2.5 shrink-0 fill-current" :class="o.dot" /> {{ o.label }}
        </button>
      </div>
      <input
        v-model="note" maxlength="120" placeholder="Note (optional), e.g. At client site"
        class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none"
      />
      <label class="block text-[11px] font-semibold text-slate-500">
        Clear after
        <select v-model="clearAfter" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
          <option v-for="c in CLEAR_AFTER" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
      </label>
      <input
        v-if="clearAfter === 'custom'" v-model="customUntil" type="datetime-local" aria-label="Status ends at"
        class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
      />
      <p v-if="error" class="text-[11px] font-semibold text-rose-600">{{ error }}</p>
      <div class="flex items-center justify-between gap-2">
        <button v-if="current" type="button" class="text-xs font-semibold text-slate-500 hover:text-rose-600" :disabled="saving" @click="apply(true)">
          Clear status
        </button>
        <span v-else></span>
        <button type="button" :disabled="saving" class="px-4 py-2 rounded-xl bg-[#1989d9] text-white text-xs font-semibold disabled:opacity-50" @click="apply()">
          {{ saving ? 'Saving…' : 'Set status' }}
        </button>
      </div>
    </div>
  </div>
</template>
