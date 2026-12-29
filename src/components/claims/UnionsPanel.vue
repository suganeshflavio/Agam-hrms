<script setup lang="ts">
import { computed, ref } from 'vue'
import { Eye, Inbox, Pencil, Plus, Trash2, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import { useMoney } from '@/composables/useMoney'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import type { ApiError } from '@/services/apiClient'
import type { TradeUnion, UnionRule } from '@/types/hrms'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { RATE_TYPES, RULE_TYPES, humanize, inputCls } from './claimLabels'

// Unions master: each union's claim rules (hourly at the employee's OT / DT /
// NP / day-off rate, or a flat amount after minimum hours) and their benefits.
const { can } = usePermissions()
const { formatMoney } = useMoney()
const canManage = computed(() => can('claims', 'edit'))

const { data: unions, isLoading, error } = useApiQuery<TradeUnion[]>(hrmsApi.endpoints.getUnions)
const [saveUnion, { isLoading: saving }] = useApiMutation(hrmsApi.endpoints.saveUnion)
const [deleteUnion] = useApiMutation(hrmsApi.endpoints.deleteUnion)

const viewing = ref<TradeUnion | null>(null)
const message = ref('')

// ---- Create / edit
type RuleForm = Omit<UnionRule, 'flatAmount' | 'minimumHours'> & { flatAmount: string | number; minimumHours: string | number }
const editing = ref<{ id?: string; name: string; code: string; description: string; active: boolean; rules: RuleForm[] } | null>(null)
const formError = ref('')
const blankRule = (priority: number): RuleForm => ({
  ruleType: '', paymentType: 'hourly', rateType: 'ot', priority, flatAmount: '', minimumHours: '', benefits: [],
})
const openEdit = (u?: TradeUnion) => {
  formError.value = ''
  editing.value = u
    ? {
        id: u.id, name: u.name, code: u.code, description: u.description, active: u.active,
        rules: u.rules.map((r) => ({ ...r, flatAmount: r.flatAmount ?? '', minimumHours: r.minimumHours ?? '', benefits: r.benefits.map((b) => ({ ...b })) })),
      }
    : { name: '', code: '', description: '', active: true, rules: [blankRule(1)] }
}
const addRule = () => editing.value?.rules.push(blankRule((editing.value?.rules.length || 0) + 1))
const addBenefit = (r: RuleForm) => r.benefits.push({ benefitType: '', amount: 0, hrConfirmationRequired: false, condition: '' })

const save = async () => {
  const e = editing.value
  if (!e) return
  if (!e.name.trim()) return (formError.value = 'Enter the union name')
  for (const [i, r] of e.rules.entries()) {
    if (!r.ruleType.trim()) return (formError.value = `Rule ${i + 1}: choose or type the rule type`)
    if (r.paymentType === 'flat' && !(Number(r.flatAmount) > 0)) return (formError.value = `Rule ${i + 1}: enter the flat amount`)
    if (r.benefits.some((b) => !b.benefitType.trim())) return (formError.value = `Rule ${i + 1}: every benefit needs a name`)
  }
  const { error: err } = await saveUnion({
    id: e.id, name: e.name.trim(), code: e.code.trim() || undefined, description: e.description, active: e.active,
    rules: e.rules.map((r) => ({
      ruleType: r.ruleType.trim().toLowerCase().replace(/\s+/g, '_'), paymentType: r.paymentType, rateType: r.rateType,
      priority: Number(r.priority) || 0,
      flatAmount: r.paymentType === 'flat' ? Number(r.flatAmount) : null,
      minimumHours: r.minimumHours === '' ? null : Number(r.minimumHours),
      benefits: r.benefits.map((b) => ({ benefitType: b.benefitType.trim(), amount: Number(b.amount) || 0, hrConfirmationRequired: b.hrConfirmationRequired, condition: b.condition })),
    })),
  } as never)
  if (err) return (formError.value = (err as ApiError).data || 'Could not save the union')
  message.value = e.id ? 'Union updated' : 'Union added'
  editing.value = null
}

const { ask, cancel: cancelConfirm, confirm: confirmAction, dialogProps } = useConfirmDialog()
const remove = (u: TradeUnion) =>
  ask({
    title: 'Delete union?',
    message: `Delete ${u.name} and its claim rules? Claims already made keep their amounts.`,
    confirmLabel: 'Delete',
    loadingLabel: 'Deleting…',
    tone: 'danger',
    fallbackError: 'Could not delete the union',
    onConfirm: async () => {
      const res = await deleteUnion(u.id)
      if (!res.error) message.value = 'Union deleted'
      return res
    },
  })

const ruleAmount = (r: UnionRule) =>
  r.paymentType === 'flat' ? `Flat ${formatMoney(r.flatAmount || 0)}` : `Hourly × ${r.rateLabel || r.rateType}`
</script>

<template>
  <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden" data-section="unions">
    <div class="p-4 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 dark:border-slate-800">
      <div>
        <h2 class="text-base font-bold text-slate-900 dark:text-white">Unions &amp; Rules</h2>
        <p class="text-xs text-slate-500 mt-0.5">Set each employee's union and rates on their profile (Union &amp; claim rates card).</p>
      </div>
      <button v-if="canManage" type="button" data-add-union class="self-start flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white cursor-pointer" @click="openEdit()">
        <Plus class="w-4 h-4" /> Add union
      </button>
    </div>
    <p v-if="message" class="mx-4 sm:mx-6 mt-4 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">{{ message }}</p>

    <div v-if="error" class="p-10 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load unions' }}</div>
    <div v-else-if="isLoading && !unions" class="p-10 text-center text-sm text-slate-400">Loading…</div>
    <div v-else-if="!unions?.length" class="p-10 flex flex-col items-center gap-2 text-sm text-slate-400"><Inbox class="w-8 h-8" /> No unions yet.</div>
    <div v-else class="overflow-x-auto">
      <table class="w-full text-xs">
        <thead class="text-left text-slate-500 bg-slate-50 dark:bg-slate-800/50">
          <tr><th class="px-6 py-3">Union</th><th class="px-3 py-3">Code</th><th class="px-3 py-3">Rules</th><th class="px-3 py-3">Members</th><th class="px-3 py-3">Status</th><th class="px-6 py-3 text-right">Actions</th></tr>
        </thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
          <tr v-for="u in unions" :key="u.id" :data-union="u.code">
            <td class="px-6 py-3"><p class="font-bold text-slate-900 dark:text-white">{{ u.name }}</p><p v-if="u.description" class="text-slate-500 line-clamp-1">{{ u.description }}</p></td>
            <td class="px-3 py-3 font-mono">{{ u.code }}</td>
            <td class="px-3 py-3">{{ u.rules.length }}</td>
            <td class="px-3 py-3">{{ u.members }}</td>
            <td class="px-3 py-3"><span class="px-2 py-0.5 rounded-lg font-bold" :class="u.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'">{{ u.active ? 'Active' : 'Inactive' }}</span></td>
            <td class="px-6 py-3">
              <div class="flex justify-end gap-1">
                <button type="button" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" :aria-label="`View ${u.name}`" @click="viewing = u"><Eye class="w-4 h-4" /></button>
                <template v-if="canManage">
                  <button type="button" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" :aria-label="`Edit ${u.name}`" @click="openEdit(u)"><Pencil class="w-4 h-4" /></button>
                  <button type="button" class="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer" :aria-label="`Delete ${u.name}`" @click="remove(u)"><Trash2 class="w-4 h-4" /></button>
                </template>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- View details -->
    <div v-if="viewing" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="viewing = null">
      <div class="w-full sm:max-w-3xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-5" role="dialog" aria-label="Union details">
        <div class="flex items-start justify-between">
          <h3 class="text-lg font-bold text-slate-900 dark:text-white">{{ viewing.name }} Details</h3>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="viewing = null"><X class="w-5 h-5" /></button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div><p class="text-slate-400">Code</p><p class="font-semibold font-mono">{{ viewing.code }}</p></div>
          <div><p class="text-slate-400">Status</p><p class="font-semibold">{{ viewing.active ? 'Active' : 'Inactive' }}</p></div>
          <div><p class="text-slate-400">Members</p><p class="font-semibold">{{ viewing.members }}</p></div>
          <div class="col-span-2 sm:col-span-4" v-if="viewing.description"><p class="text-slate-400">Description</p><p class="font-semibold">{{ viewing.description }}</p></div>
        </div>
        <div>
          <h4 class="text-sm font-bold text-slate-900 dark:text-white mb-2">Rules</h4>
          <div class="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-800">
            <table class="w-full text-xs">
              <thead class="text-left text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <tr><th class="px-3 py-2">Rule type</th><th class="px-3 py-2">Payment</th><th class="px-3 py-2">Rate</th><th class="px-3 py-2">Priority</th><th class="px-3 py-2">Amount</th><th class="px-3 py-2">Min hours</th></tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                <tr v-for="r in viewing.rules" :key="r.id">
                  <td class="px-3 py-2 font-semibold">{{ humanize(r.ruleType) }}</td>
                  <td class="px-3 py-2">{{ humanize(r.paymentType) }}</td>
                  <td class="px-3 py-2">{{ r.paymentType === 'flat' ? '—' : r.rateLabel }}</td>
                  <td class="px-3 py-2">{{ r.priority }}</td>
                  <td class="px-3 py-2">{{ ruleAmount(r) }}</td>
                  <td class="px-3 py-2">{{ r.minimumHours ?? '—' }}</td>
                </tr>
                <tr v-if="!viewing.rules.length"><td colspan="6" class="px-3 py-4 text-center text-slate-400">No rules.</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h4 class="text-sm font-bold text-slate-900 dark:text-white mb-2">Benefits</h4>
          <div class="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-800">
            <table class="w-full text-xs">
              <thead class="text-left text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <tr><th class="px-3 py-2">Rule type</th><th class="px-3 py-2">Benefit</th><th class="px-3 py-2">Amount</th><th class="px-3 py-2">HR confirmation</th><th class="px-3 py-2">Condition</th></tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                <template v-for="r in viewing.rules" :key="r.id">
                  <tr v-for="b in r.benefits" :key="b.id">
                    <td class="px-3 py-2">{{ humanize(r.ruleType) }}</td>
                    <td class="px-3 py-2 font-semibold">{{ b.benefitType }}</td>
                    <td class="px-3 py-2">{{ formatMoney(b.amount) }}</td>
                    <td class="px-3 py-2">{{ b.hrConfirmationRequired ? 'Required' : 'No' }}</td>
                    <td class="px-3 py-2">{{ b.condition || '—' }}</td>
                  </tr>
                </template>
                <tr v-if="!viewing.rules.some((r) => r.benefits.length)"><td colspan="5" class="px-3 py-4 text-center text-slate-400">No benefits.</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Create / edit -->
    <div v-if="editing" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="editing = null">
      <form class="w-full sm:max-w-3xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4" role="dialog" aria-label="Union form" @submit.prevent="save">
        <div class="flex items-start justify-between">
          <h3 class="text-lg font-bold text-slate-900 dark:text-white">{{ editing.id ? `Edit ${editing.name}` : 'Add union' }}</h3>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="editing = null"><X class="w-5 h-5" /></button>
        </div>
        <div class="grid sm:grid-cols-2 gap-3">
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Union name<input v-model="editing.name" :class="inputCls" placeholder="e.g. BITU" data-union-name /></label>
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Code<input v-model="editing.code" :class="inputCls" placeholder="Auto from the name" /></label>
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 sm:col-span-2">Description<textarea v-model="editing.description" rows="2" :class="[inputCls, 'resize-none']"></textarea></label>
          <label class="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><input v-model="editing.active" type="checkbox" class="accent-[#1989d9]" /> Active</label>
        </div>
        <datalist id="union-rule-types"><option v-for="t in RULE_TYPES" :key="t" :value="t">{{ humanize(t) }}</option></datalist>
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="text-sm font-bold text-slate-900 dark:text-white">Rules</h4>
            <button type="button" class="flex items-center gap-1 text-xs font-bold text-[#1989d9] cursor-pointer" @click="addRule"><Plus class="w-3.5 h-3.5" /> Add rule</button>
          </div>
          <div v-for="(r, i) in editing.rules" :key="i" class="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3" :data-rule-row="i">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold text-slate-500">Rule {{ i + 1 }}</p>
              <button type="button" class="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer" aria-label="Remove rule" @click="editing.rules.splice(i, 1)"><Trash2 class="w-4 h-4" /></button>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Rule type<input v-model="r.ruleType" list="union-rule-types" :class="inputCls" placeholder="scheduled_overtime" /></label>
              <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Payment
                <select v-model="r.paymentType" :class="inputCls"><option value="hourly">Hourly</option><option value="flat">Flat</option></select>
              </label>
              <label v-if="r.paymentType === 'hourly'" class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Rate
                <select v-model="r.rateType" :class="inputCls"><option v-for="t in RATE_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option></select>
              </label>
              <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Priority<input v-model="r.priority" type="number" min="0" :class="inputCls" /></label>
              <label v-if="r.paymentType === 'flat'" class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Flat amount<input v-model="r.flatAmount" type="number" min="0" step="0.01" :class="inputCls" /></label>
              <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Minimum hours<input v-model="r.minimumHours" type="number" min="0" max="24" step="0.25" :class="inputCls" placeholder="None" /></label>
            </div>
            <div class="space-y-2">
              <div v-for="(b, j) in r.benefits" :key="j" class="grid grid-cols-2 sm:grid-cols-[1.4fr_0.8fr_1.4fr_auto_auto] gap-2 items-end">
                <label class="block text-[11px] font-semibold text-slate-500">Benefit<input v-model="b.benefitType" :class="inputCls" placeholder="e.g. Meal allowance" /></label>
                <label class="block text-[11px] font-semibold text-slate-500">Amount<input v-model="b.amount" type="number" min="0" step="0.01" :class="inputCls" /></label>
                <label class="block text-[11px] font-semibold text-slate-500">Condition<input v-model="b.condition" :class="inputCls" placeholder="Optional" /></label>
                <label class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 pb-3"><input v-model="b.hrConfirmationRequired" type="checkbox" class="accent-[#1989d9]" /> HR confirms</label>
                <button type="button" class="mb-2 p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer" aria-label="Remove benefit" @click="r.benefits.splice(j, 1)"><X class="w-4 h-4" /></button>
              </div>
              <button type="button" class="flex items-center gap-1 text-xs font-bold text-[#1989d9] cursor-pointer" @click="addBenefit(r)"><Plus class="w-3.5 h-3.5" /> Add benefit</button>
            </div>
          </div>
        </div>
        <p v-if="formError" role="alert" class="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-600 dark:bg-rose-950/50">{{ formError }}</p>
        <button type="submit" :disabled="saving" class="w-full px-4 py-2.5 rounded-xl text-sm font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer">{{ saving ? 'Saving…' : 'Save union' }}</button>
      </form>
    </div>
    <ConfirmDialog v-bind="dialogProps" @cancel="cancelConfirm" @confirm="confirmAction" />
  </div>
</template>
