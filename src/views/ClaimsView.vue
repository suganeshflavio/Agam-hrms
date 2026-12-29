<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CheckCircle2, HandCoins, Inbox, Plus, X, XCircle } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import { useMoney } from '@/composables/useMoney'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import type { ApiError } from '@/services/apiClient'
import type { Claim, ClaimInput, ClaimOptions, ClaimPreview } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'
import RefreshButton from '@/components/common/RefreshButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import UnionsPanel from '@/components/claims/UnionsPanel.vue'
import { CLAIM_STATUS, humanize, inputCls } from '@/components/claims/claimLabels'

// Union claims: employees claim overtime / holiday work under their union's
// rules; approval follows the "Claim" workflow; approved claims are paid in
// the next payroll run.
const { user, can } = usePermissions()
const { formatMoney } = useMoney()
const myId = computed(() => user.value?.employeeId || '')
const hasProfile = computed(() => !!myId.value)
const canSeeUnions = computed(() => can('claims') || can('claims', 'edit'))

const tab = ref<'claims' | 'unions'>('claims')
const filter = ref<'all' | 'mine' | 'approvals' | 'pending'>('all')

const { data: claims, isLoading, error } = useApiQuery<Claim[]>(hrmsApi.endpoints.getClaims)
const { data: options } = useApiQuery<ClaimOptions>(hrmsApi.endpoints.getClaimOptions, undefined, { skip: () => !hasProfile.value })
const [previewClaim] = useApiMutation<ClaimPreview, ClaimInput>(hrmsApi.endpoints.previewClaim)
const [createClaim, { isLoading: saving }] = useApiMutation<Claim, ClaimInput>(hrmsApi.endpoints.createClaim)
const [decide] = useApiMutation(hrmsApi.endpoints.decideClaim)
const [cancel] = useApiMutation(hrmsApi.endpoints.cancelClaim)

const waitingOnMe = computed(() => (claims.value || []).filter((c) => c.canAct && c.status === 'Pending'))
const rows = computed(() => {
  const list = claims.value || []
  if (filter.value === 'mine') return list.filter((c) => c.employeeId === myId.value)
  if (filter.value === 'approvals') return waitingOnMe.value
  if (filter.value === 'pending') return list.filter((c) => c.status === 'Pending')
  return list
})
const filters = computed(() => [
  { key: 'all' as const, label: 'All', count: claims.value?.length || 0 },
  ...(hasProfile.value ? [{ key: 'mine' as const, label: 'My claims', count: (claims.value || []).filter((c) => c.employeeId === myId.value).length }] : []),
  { key: 'approvals' as const, label: 'Waiting for me', count: waitingOnMe.value.length },
  { key: 'pending' as const, label: 'Pending', count: (claims.value || []).filter((c) => c.status === 'Pending').length },
])

// ---- New claim
const rules = computed(() => options.value?.rules || [])
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const showForm = ref(false)
const form = ref({ ruleId: '', claimDate: today(), mode: 'times' as 'times' | 'hours', startTime: '', endTime: '', hours: '', benefitIds: [] as string[], reason: '' })
const formError = ref('')
const preview = ref<ClaimPreview | null>(null)
const previewError = ref('')
const message = ref('')
const selectedRule = computed(() => rules.value.find((r) => r.id === form.value.ruleId))
const ruleLabel = (r: { ruleType: string; paymentType: string; rateLabel?: string; flatAmount?: number | null; minimumHours?: number | null }) =>
  r.paymentType === 'flat'
    ? `${humanize(r.ruleType)} — flat ${formatMoney(r.flatAmount || 0)}${r.minimumHours ? ` (min ${r.minimumHours} h)` : ''}`
    : `${humanize(r.ruleType)} — hourly at ${r.rateLabel}`

const openForm = () => {
  form.value = { ruleId: rules.value[0]?.id || '', claimDate: today(), mode: 'times', startTime: '', endTime: '', hours: '', benefitIds: [], reason: '' }
  formError.value = ''
  preview.value = null
  previewError.value = ''
  showForm.value = true
}
const input = (): ClaimInput => {
  const f = form.value
  return {
    ruleId: f.ruleId,
    claimDate: f.claimDate,
    ...(f.mode === 'times' ? { startTime: f.startTime, endTime: f.endTime } : { hours: f.hours }),
    benefitIds: f.benefitIds,
    reason: f.reason.trim() || undefined,
  }
}
const ready = () => {
  const f = form.value
  return !!(f.ruleId && f.claimDate && (f.mode === 'times' ? f.startTime && f.endTime : Number(f.hours) > 0))
}
// Live amount: recalculated by the server as the form changes.
let previewSeq = 0
watch(
  () => [showForm.value, JSON.stringify(form.value)],
  async () => {
    if (!showForm.value || !ready()) {
      preview.value = null
      previewError.value = ''
      return
    }
    const seq = ++previewSeq
    const res = await previewClaim(input())
    if (seq !== previewSeq) return
    preview.value = res.data || null
    previewError.value = res.error ? (res.error as ApiError).data || 'Could not work out the amount' : ''
  },
)
watch(
  () => form.value.ruleId,
  () => (form.value.benefitIds = []),
)
const submit = async () => {
  if (!form.value.ruleId) return (formError.value = 'Choose the claim type')
  if (!form.value.claimDate) return (formError.value = 'Pick the date you worked')
  if (!ready()) return (formError.value = form.value.mode === 'times' ? 'Enter the start and end time' : 'Enter the hours worked')
  const { error: err } = await createClaim(input())
  if (err) return (formError.value = (err as ApiError).data || 'Could not submit the claim')
  showForm.value = false
  filter.value = 'mine'
  message.value = 'Claim sent for approval. Once approved, it is paid with the next payroll.'
}

// ---- Approve / reject / cancel
const busyId = ref('')
const { ask, cancel: cancelConfirm, confirm: confirmAction, dialogProps } = useConfirmDialog()
const act = async (c: Claim, status: 'Approved' | 'Rejected') => {
  if (status === 'Approved') {
    busyId.value = c.id
    const { error: err } = await decide({ id: c.id, status })
    busyId.value = ''
    message.value = err ? (err as ApiError).data || 'Could not update the claim' : 'Claim approved'
    return
  }
  ask({
    title: 'Reject claim?',
    message: `Reject ${c.employeeName}'s ${humanize(c.ruleType).toLowerCase()} claim of ${formatMoney(c.amount)} for ${formatDay(c.claimDate)}?`,
    confirmLabel: 'Reject',
    loadingLabel: 'Rejecting…',
    tone: 'danger',
    reasonLabel: 'Reason for rejecting',
    fallbackError: 'Could not update the claim',
    onConfirm: async (reason) => {
      busyId.value = c.id
      try {
        const res = await decide({ id: c.id, status, remarks: reason })
        if (!res.error) message.value = 'Claim rejected'
        return res
      } finally {
        busyId.value = ''
      }
    },
  })
}
const withdraw = (c: Claim) => {
  ask({
    title: 'Cancel this claim?',
    message: `Are you sure you want to cancel your ${humanize(c.ruleType).toLowerCase()} claim for ${formatDay(c.claimDate)}? This can't be undone.`,
    confirmLabel: 'Yes, cancel it',
    cancelLabel: 'Keep it',
    loadingLabel: 'Cancelling…',
    tone: 'danger',
    fallbackError: 'Could not cancel the claim',
    onConfirm: async () => {
      busyId.value = c.id
      try {
        const res = await cancel(c.id)
        if (!res.error) message.value = 'Claim cancelled'
        return res
      } finally {
        busyId.value = ''
      }
    },
  })
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-2xl bg-[#1989d9]/10 text-[#1989d9] flex items-center justify-center shrink-0"><HandCoins class="w-5 h-5" /></div>
        <div>
          <h1 class="text-xl font-bold text-slate-900 dark:text-white">Union Claims</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Overtime and holiday-work claims under union rules. Approved claims are paid in the next payroll.</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <RefreshButton compact :tags="['Claims', 'Unions']" label="Refresh claims" />
        <button
          v-if="hasProfile && tab === 'claims'" type="button" data-new-claim
          class="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white hover:bg-[#1478c0] cursor-pointer"
          @click="openForm"
        >
          <Plus class="w-4 h-4" /> New claim
        </button>
      </div>
    </div>

    <div v-if="canSeeUnions" class="flex gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 w-fit">
      <button
        v-for="t in [{ key: 'claims', label: 'Claims' }, { key: 'unions', label: 'Unions & Rules' }] as const" :key="t.key" type="button"
        class="px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
        :class="tab === t.key ? 'bg-white dark:bg-slate-900 text-[#1989d9] shadow-xs' : 'text-slate-500'"
        @click="tab = t.key"
      >{{ t.label }}</button>
    </div>

    <UnionsPanel v-if="tab === 'unions' && canSeeUnions" />

    <div v-else class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
      <div class="p-4 sm:px-6 flex flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800">
        <button
          v-for="f in filters" :key="f.key" type="button" :data-filter="f.key"
          class="px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
          :class="filter === f.key ? 'bg-[#1989d9] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'"
          @click="filter = f.key"
        >{{ f.label }} <span class="opacity-70">{{ f.count }}</span></button>
      </div>
      <p v-if="message" class="mx-4 sm:mx-6 mt-4 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">{{ message }}</p>

      <div v-if="error" class="p-10 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load claims' }}</div>
      <div v-else-if="isLoading && !claims" class="p-10 text-center text-sm text-slate-400">Loading…</div>
      <div v-else-if="!rows.length" class="p-10 flex flex-col items-center gap-2 text-sm text-slate-400"><Inbox class="w-8 h-8" /> No claims here.</div>
      <ul v-else class="divide-y divide-slate-100 dark:divide-slate-800">
        <li v-for="c in rows" :key="c.id" class="p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center gap-3" :data-claim="c.id">
          <div class="lg:w-56 shrink-0">
            <p class="text-sm font-bold text-slate-900 dark:text-white">{{ c.employeeId === myId ? 'You' : c.employeeName }}</p>
            <p class="text-xs text-slate-500">{{ c.department }} · {{ c.union }}</p>
          </div>
          <div class="flex-1 min-w-0 text-xs space-y-0.5">
            <p class="font-semibold text-slate-800 dark:text-slate-100">
              {{ humanize(c.ruleType) }} · {{ formatDay(c.claimDate) }}<template v-if="c.startTime"> · {{ c.startTime }}–{{ c.endTime }}</template> · {{ c.hours }} h
            </p>
            <p class="text-slate-500">
              <template v-if="c.paymentType === 'flat'">Flat {{ formatMoney(c.baseAmount) }}</template>
              <template v-else>{{ c.hours }} h × {{ formatMoney(c.rate) }} ({{ c.rateLabel }}) = {{ formatMoney(c.baseAmount) }}</template>
              <template v-if="c.benefits?.length"> + {{ c.benefits.map((b) => b.benefitType).join(', ') }} {{ formatMoney(c.benefitsAmount) }}</template>
            </p>
            <p v-if="c.reason" class="text-slate-600 dark:text-slate-300">“{{ c.reason }}”</p>
            <p v-if="c.status === 'Pending' && c.waitingFor" class="text-amber-600 dark:text-amber-400">Waiting for {{ c.waitingFor }}</p>
            <p v-if="c.paid" class="text-emerald-600">Paid in {{ c.payrollPeriod }} payroll</p>
            <p v-else-if="c.status === 'Approved'" class="text-slate-500">To be paid in the next payroll</p>
            <p v-if="c.rejectionReason" class="text-rose-600 dark:text-rose-400">Reason for rejection: {{ c.rejectionReason }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <span class="text-sm font-bold text-slate-900 dark:text-white">{{ formatMoney(c.amount) }}</span>
            <span class="px-2.5 py-1 rounded-lg text-[11px] font-bold" :class="CLAIM_STATUS[c.status]">{{ c.status }}</span>
            <template v-if="c.canAct && c.status === 'Pending'">
              <button type="button" :disabled="busyId === c.id" class="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-white disabled:opacity-50 cursor-pointer" @click="act(c, 'Approved')"><CheckCircle2 class="w-3.5 h-3.5" /> Approve</button>
              <button type="button" :disabled="busyId === c.id" class="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-50 text-rose-600 dark:bg-rose-950/50 disabled:opacity-50 cursor-pointer" @click="act(c, 'Rejected')"><XCircle class="w-3.5 h-3.5" /> Reject</button>
            </template>
            <button v-if="c.canCancel" type="button" :disabled="busyId === c.id" class="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer" @click="withdraw(c)">Cancel</button>
          </div>
        </li>
      </ul>
    </div>

    <div v-if="showForm" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="showForm = false">
      <form class="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4" role="dialog" aria-label="New claim" @submit.prevent="submit">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="text-lg font-bold text-slate-900 dark:text-white">New claim</h3>
            <p v-if="options?.profile.union" class="text-xs text-slate-500">{{ options.profile.union }}</p>
          </div>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="showForm = false"><X class="w-5 h-5" /></button>
        </div>
        <p v-if="!rules.length" class="px-3 py-2 rounded-xl text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
          You are not linked to a union with claim rules yet. Ask HR to set your union and rates on your profile.
        </p>
        <template v-else>
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Claim type
            <select v-model="form.ruleId" :class="inputCls" data-claim-rule>
              <option v-for="r in rules" :key="r.id" :value="r.id">{{ ruleLabel(r) }}</option>
            </select>
          </label>
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Date worked
            <input v-model="form.claimDate" type="date" :max="today()" :class="inputCls" data-claim-date />
          </label>
          <div class="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 w-fit text-xs font-bold">
            <button type="button" class="px-3 py-1 rounded-lg cursor-pointer" :class="form.mode === 'times' ? 'bg-white dark:bg-slate-900 text-[#1989d9]' : 'text-slate-500'" @click="form.mode = 'times'">Start &amp; end time</button>
            <button type="button" class="px-3 py-1 rounded-lg cursor-pointer" :class="form.mode === 'hours' ? 'bg-white dark:bg-slate-900 text-[#1989d9]' : 'text-slate-500'" @click="form.mode = 'hours'">Hours</button>
          </div>
          <div v-if="form.mode === 'times'" class="grid grid-cols-2 gap-3">
            <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Start time<input v-model="form.startTime" type="time" :class="inputCls" data-claim-start /></label>
            <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">End time<input v-model="form.endTime" type="time" :class="inputCls" data-claim-end /></label>
          </div>
          <label v-else class="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Hours worked
            <input v-model="form.hours" type="number" min="0.25" max="24" step="0.25" :class="inputCls" data-claim-hours />
          </label>
          <fieldset v-if="selectedRule?.benefits.length" class="space-y-2">
            <legend class="text-xs font-semibold text-slate-600 dark:text-slate-300">Benefits that apply</legend>
            <label v-for="b in selectedRule.benefits" :key="b.id" class="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input v-model="form.benefitIds" type="checkbox" :value="b.id" class="mt-0.5 accent-[#1989d9]" />
              <span>
                {{ b.benefitType }} · {{ formatMoney(b.amount) }}
                <span v-if="b.hrConfirmationRequired" class="ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 text-[10px] font-bold">HR confirms</span>
                <span v-if="b.condition" class="block text-slate-500">{{ b.condition }}</span>
              </span>
            </label>
          </fieldset>
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Reason (optional)
            <textarea v-model="form.reason" rows="2" maxlength="500" :class="[inputCls, 'resize-none']"></textarea>
          </label>
          <div class="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs space-y-1" data-claim-preview>
            <template v-if="preview">
              <p class="text-slate-500">
                <template v-if="preview.paymentType === 'flat'">Flat amount {{ formatMoney(preview.baseAmount) }} ({{ preview.hours }} h worked)</template>
                <template v-else>{{ preview.hours }} h × {{ formatMoney(preview.rate) }} = {{ formatMoney(preview.baseAmount) }}</template>
              </p>
              <p v-if="preview.benefitsAmount" class="text-slate-500">Benefits {{ formatMoney(preview.benefitsAmount) }}</p>
              <p class="text-base font-bold text-slate-900 dark:text-white">Total {{ formatMoney(preview.amount) }}</p>
            </template>
            <p v-else-if="previewError" class="font-semibold text-rose-600">{{ previewError }}</p>
            <p v-else class="text-slate-400">Fill in the date and time to see the amount.</p>
          </div>
        </template>
        <p v-if="formError" role="alert" class="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-600 dark:bg-rose-950/50">{{ formError }}</p>
        <button type="submit" :disabled="saving || !rules.length" class="w-full px-4 py-2.5 rounded-xl text-sm font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer">{{ saving ? 'Sending…' : 'Send for approval' }}</button>
      </form>
    </div>
    <ConfirmDialog v-bind="dialogProps" @cancel="cancelConfirm" @confirm="confirmAction" />
  </div>
</template>
