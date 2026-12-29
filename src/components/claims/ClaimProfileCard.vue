<script setup lang="ts">
import { computed, ref } from 'vue'
import { HandCoins, Pencil } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import { useMoney } from '@/composables/useMoney'
import type { ApiError } from '@/services/apiClient'
import type { ClaimProfile, TradeUnion } from '@/types/hrms'
import { RATE_TYPES, inputCls } from './claimLabels'

// An employee's union and the hourly rates their claims are paid at.
const props = defineProps<{ employeeId: string }>()
const { can } = usePermissions()
const canManage = computed(() => can('claims', 'edit'))

const { data: profile, error } = useApiQuery<ClaimProfile>(hrmsApi.endpoints.getClaimProfile, () => props.employeeId)
const { data: unions } = useApiQuery<TradeUnion[]>(hrmsApi.endpoints.getUnions, undefined, { skip: () => !canManage.value })
const [update, { isLoading: saving }] = useApiMutation(hrmsApi.endpoints.updateClaimProfile)
const { formatMoney } = useMoney()

const editing = ref(false)
const form = ref<Record<string, string>>({})
const formError = ref('')
const saved = ref('')
const open = () => {
  const p = profile.value
  form.value = {
    unionId: p?.unionId || '',
    ...Object.fromEntries(RATE_TYPES.map((t) => [t.field, p?.[t.field] != null ? String(p[t.field]) : ''])),
  }
  formError.value = ''
  saved.value = ''
  editing.value = true
}
const save = async () => {
  const { error: err } = await update({ id: props.employeeId, ...form.value })
  if (err) return (formError.value = (err as ApiError).data || 'Could not save the rates')
  editing.value = false
  saved.value = 'Union and rates saved'
}
</script>

<template>
  <div v-if="!error" class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 md:p-8 space-y-4" data-claim-profile>
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-2xl bg-[#1989d9]/10 text-[#1989d9] flex items-center justify-center"><HandCoins class="w-5 h-5" /></div>
        <div>
          <h2 class="text-base font-bold text-slate-900 dark:text-white">Union &amp; claim rates</h2>
          <p class="text-xs text-slate-500">Hourly claims are paid at these rates.</p>
        </div>
      </div>
      <button v-if="canManage && !editing" type="button" class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer" @click="open">
        <Pencil class="w-3.5 h-3.5" /> Edit
      </button>
    </div>
    <p v-if="saved" class="px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50">{{ saved }}</p>

    <form v-if="editing" class="grid grid-cols-2 sm:grid-cols-5 gap-3" @submit.prevent="save">
      <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 col-span-2 sm:col-span-1">Union
        <select v-model="form.unionId" :class="inputCls" data-claim-union>
          <option value="">No union</option>
          <option v-for="u in unions || []" :key="u.id" :value="u.id">{{ u.name }}</option>
        </select>
      </label>
      <label v-for="t in RATE_TYPES" :key="t.field" class="block text-xs font-semibold text-slate-600 dark:text-slate-300">{{ t.label }} rate
        <input v-model="form[t.field]" type="number" min="0" step="0.01" :class="inputCls" :data-rate="t.value" />
      </label>
      <p v-if="formError" role="alert" class="col-span-full px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-600 dark:bg-rose-950/50">{{ formError }}</p>
      <div class="col-span-full flex gap-2">
        <button type="submit" :disabled="saving" class="px-4 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer">{{ saving ? 'Saving…' : 'Save' }}</button>
        <button type="button" class="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer" @click="editing = false">Cancel</button>
      </div>
    </form>
    <div v-else class="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
      <div><p class="text-slate-400">Union</p><p class="font-semibold text-slate-800 dark:text-slate-100">{{ profile?.union || 'Not set' }}</p></div>
      <div v-for="t in RATE_TYPES" :key="t.field">
        <p class="text-slate-400">{{ t.label }}</p>
        <p class="font-semibold text-slate-800 dark:text-slate-100">{{ profile?.[t.field] != null ? formatMoney(profile[t.field] as number) : '—' }}</p>
      </div>
    </div>
  </div>
</template>
